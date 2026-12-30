const TAG = "[SafeComment]";
const log = (...args) => console.log(TAG, ...args);
const warn = (...args) => console.warn(TAG, ...args);

let configPromise = null;
let lastError = null;
let ollamaQueue = Promise.resolve();
let supportsSchemaFormat = true;
const modelSupportsThink = new Map();

log("background worker started");

const BATCH_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "integer" },
          score: { type: "integer" },
          reason: { type: "string" }
        },
        required: ["id", "score", "reason"]
      }
    }
  },
  required: ["items"]
};

const SCORE_SCHEMA = {
  type: "object",
  properties: {
    score: { type: "integer" },
    reason: { type: "string" }
  },
  required: ["score", "reason"]
};

async function ensureLocalOllamaHeaderRule() {
  if (!chrome.declarativeNetRequest?.updateDynamicRules) return;
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [11434, 11435],
      addRules: [
        {
          id: 11434,
          priority: 1,
          action: {
            type: "modifyHeaders",
            requestHeaders: [{ header: "origin", operation: "set", value: "http://127.0.0.1" }]
          },
          condition: {
            urlFilter: "||127.0.0.1:11434/",
            resourceTypes: ["xmlhttprequest", "other"]
          }
        },
        {
          id: 11435,
          priority: 1,
          action: {
            type: "modifyHeaders",
            requestHeaders: [{ header: "origin", operation: "set", value: "http://localhost" }]
          },
          condition: {
            urlFilter: "||localhost:11434/",
            resourceTypes: ["xmlhttprequest", "other"]
          }
        }
      ]
    });
  } catch (err) {
    warn("declarativeNetRequest rule skipped (ensure OLLAMA_ORIGINS is set if 403 occurs):", err?.message || err);
  }
}

ensureLocalOllamaHeaderRule();

function parseEnv(text) {
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

async function loadConfig() {
  if (!configPromise) {
    const url = chrome.runtime.getURL(".env");
    log("loading .env", url);
    configPromise = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`missing .env (${response.status})`);
        return response.text();
      })
      .then((text) => parseEnv(text))
      .catch((error) => {
        warn("could not read .env, using defaults.", error?.message || error);
        return {};
      });
  }

  const baseEnv = await configPromise;
  const userPrefs = await chrome.storage.local.get(["userProvider", "geminiApiKey", "groqApiKey", "userOllamaModel"]);
  const activeEnv = { ...baseEnv };

  if (userPrefs.userProvider) {
    activeEnv.AI_PROVIDER = userPrefs.userProvider === "gemini" ? "google" : userPrefs.userProvider;
  }
  if (userPrefs.geminiApiKey) {
    activeEnv.GOOGLE_API_KEY = userPrefs.geminiApiKey;
  }
  if (userPrefs.groqApiKey) {
    activeEnv.GROQ_API_KEY = userPrefs.groqApiKey;
  }
  if (userPrefs.userOllamaModel) {
    activeEnv.OLLAMA_MODEL = userPrefs.userOllamaModel;
  }

  return activeEnv;

}


function configValue(env, key, fallback) {
  const value = (env[key] || "").trim();
  return value || fallback;
}

function preview(value, limit = 400) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (!text) return text;
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function parseModelJson(rawText) {
  if (!rawText) {
    warn("model returned empty text");
    return null;
  }
  const cleaned = String(rawText)
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const attempts = [cleaned];
  const objStart = cleaned.indexOf("{");
  const objEnd = cleaned.lastIndexOf("}");
  const arrStart = cleaned.indexOf("[");
  const arrEnd = cleaned.lastIndexOf("]");
  if (objStart !== -1 && objEnd > objStart) attempts.push(cleaned.slice(objStart, objEnd + 1));
  if (arrStart !== -1 && arrEnd > arrStart) attempts.push(cleaned.slice(arrStart, arrEnd + 1));

  for (const attempt of attempts) {
    try {
      return JSON.parse(attempt);
    } catch (_) {
      // try next candidate
    }
  }
  lastError = "النموذج أعاد نصاً غير صالح كـ JSON";
  warn("could not parse model JSON:", preview(rawText));
  return null;
}

function asBatch(parsed, expectedCount = 0) {
  let list = null;
  if (Array.isArray(parsed)) list = parsed;
  else if (parsed && Array.isArray(parsed.items)) list = parsed.items;
  else if (parsed && Array.isArray(parsed.results)) list = parsed.results;
  else if (parsed && Array.isArray(parsed.comments)) list = parsed.comments;
  else if (parsed && Array.isArray(parsed.scores)) list = parsed.scores;
  else if (parsed && Array.isArray(parsed.evaluations)) list = parsed.evaluations;
  else if (parsed && typeof parsed.score !== "undefined" && expectedCount === 1) {
    list = [{ id: parsed.id ?? 0, score: parsed.score, reason: parsed.reason || "" }];
  }

  if (!list) {
    if (parsed) {
      lastError = "الاستجابة لا تحتوي على قائمة تقييمات";
      warn("JSON was not a score list:", preview(parsed));
    }
    return null;
  }

  return list.map((item, idx) => ({
    ...item,
    id: item?.id !== undefined && item?.id !== null && item?.id !== "" ? Number(item.id) : idx
  }));
}

function asScore(parsed) {
  const candidate = Array.isArray(parsed)
    ? parsed[0]
    : Array.isArray(parsed?.items)
      ? parsed.items[0]
      : parsed;
  if (!candidate || typeof candidate.score === "undefined") return null;
  const score = Number(candidate.score);
  if (!Number.isFinite(score)) return null;
  return { score, reason: String(candidate.reason || "") };
}

function fetchWithTimeout(url, options = {}, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

function enqueueOllama(task) {
  const run = ollamaQueue.then(task, task);
  ollamaQueue = run.catch(() => {});
  return run;
}

async function complete(prompt, image, schema) {
  const env = await loadConfig();
  const provider = configValue(env, "AI_PROVIDER", "ollama").toLowerCase();
  log(`calling ${provider}`, image ? "image" : "text", `prompt ${prompt.length} chars`);
  if (provider === "google") return completeGoogle(env, prompt, image);
  if (provider !== "ollama") warn("unknown AI_PROVIDER, falling back to ollama:", provider);
  return enqueueOllama(() => completeOllama(env, prompt, image, schema));
}

async function completeOllama(env, prompt, image, schema) {
  const baseUrl = configValue(env, "OLLAMA_BASE_URL", "http://127.0.0.1:11434").replace(/\/$/, "");
  const textModel = configValue(env, "OLLAMA_MODEL", "llama3.2");
  const model = image ? configValue(env, "OLLAMA_VISION_MODEL", "") : textModel;

  if (image) {
    lastError = "فحص الصور متاح في وضع السحابة (Gemini) فقط";
    return null;
  }


  const url = `${baseUrl}/api/chat`;

  // === مسار مخصص لنموذجك المدرب (syria-moderator) لمطابقة صيغة التدريب 100% ===
  if (!image && model.includes("syria-moderator")) {
    let items = null;
    const matches = prompt.match(/\[[\s\S]*?\]/g) || [];
    for (const candidate of matches) {
      try {
        const parsedArr = JSON.parse(candidate);
        if (Array.isArray(parsedArr) && parsedArr.length > 0 && parsedArr[0].text !== undefined) {
          items = parsedArr;
          break;
        }
      } catch (_) {}
    }

    if (items) {
      // إرسال 3 تعليقات معاً بالتوازي بدلاً من الانتظار الفردي البطيء
      const results = await Promise.all(
        items.map(async (item) => {
          try {
            const singleRes = await fetchWithTimeout(
              url,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  model,
                  messages: [{ role: "user", content: String(item.text).trim() }],
                  stream: false,
                  keep_alive: "30m",
                  format: "json",
                  options: {
                    temperature: 0,
                    num_predict: 35, // إيقاف التوليد فوراً بعد كتابة الـ JSON القصير
                    num_ctx: 256     // تصغير نافذة الذاكرة لتسريع الحسابات 3 أضعاف
                  }
                })
              },
              60000
            );
            if (singleRes.ok) {
              const singleData = await singleRes.json();
              let rawContent = singleData?.message?.content || "{}";
              const firstBrace = rawContent.indexOf("{");
              const lastBrace = rawContent.lastIndexOf("}");
              if (firstBrace !== -1 && lastBrace !== -1) {
                rawContent = rawContent.substring(firstBrace, lastBrace + 1);
              }
              const parsed = JSON.parse(rawContent);
              return {
                id: item.id,
                score: Number(parsed.score) || 1,
                reason: parsed.reason || "تقييم عادي"
              };
            }
          } catch (err) {
            warn("Ollama single comment error:", err);
          }
          return null;
        })
      );

      lastError = null;
      return JSON.stringify({ items: results.filter(Boolean) });
    }

  }
  // =========================================================================

  const message = { role: "user", content: prompt };
  if (image) message.images = [image.base64];

  let useThinkFalse = modelSupportsThink.get(model) !== false;
  let useSchema = Boolean(schema) && supportsSchemaFormat;

  for (let attempt = 0; attempt < 3; attempt++) {
    const payload = {
      model,
      messages: [message],
      stream: false,
      keep_alive: "30m",
      format: useSchema ? schema : "json",
      options: { temperature: 0 }
    };
    if (useThinkFalse) payload.think = false;

    log("Ollama request", { url, model, hasImage: Boolean(image), useThinkFalse, useSchema });
    const started = Date.now();
    let response;
    try {
      response = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        },
        120000
      );
    } catch (error) {
      const msg = error?.name === "AbortError"
        ? `انتهت مهلة الاتصال بـ Ollama (${Math.round((Date.now() - started) / 1000)}s)`
        : `تعذر الاتصال بـ Ollama على ${baseUrl}`;
      lastError = msg;
      warn(msg, error);
      return null;
    }

    const bodyText = await response.text();
    log(`Ollama response ${response.status} in ${Date.now() - started}ms`, preview(bodyText));

    if (!response.ok) {
      let apiErr = "";
      try {
        apiErr = JSON.parse(bodyText)?.error || "";
      } catch (_) {}

      if (response.status === 403) {
        lastError = "رفض Ollama الاتصال (403): شغّل Ollama مع OLLAMA_ORIGINS=chrome-extension://*";
        warn(lastError);
        return null;
      }

      if (response.status === 400 && useThinkFalse && /think/i.test(apiErr || bodyText)) {
        warn(`model "${model}" rejected think=false; retrying without it`);
        modelSupportsThink.set(model, false);
        useThinkFalse = false;
        continue;
      }

      if (response.status === 400 && useSchema && /format|unmarshal|schema/i.test(apiErr || bodyText)) {
        warn("Ollama rejected schema format; falling back to format='json'");
        supportsSchemaFormat = false;
        useSchema = false;
        continue;
      }

      if (response.status === 404) {
        lastError = `النموذج "${model}" غير موجود في Ollama (نفّذ: ollama pull ${model})`;
      } else {
        lastError = `خطأ من Ollama (${response.status}): ${apiErr || preview(bodyText, 120) || "غير معروف"}`;
      }
      warn(lastError);
      return null;
    }

    let data;
    try {
      data = JSON.parse(bodyText);
    } catch (error) {
      lastError = "رد Ollama لم يكن JSON صالحاً";
      warn(lastError, error);
      return null;
    }

    const content = data?.message?.content || "";
    if (!content && data?.message?.thinking) {
      lastError = "النموذج أعاد thinking بدون محتوى JSON";
      warn(lastError);
      return null;
    }
    if (!content) {
      lastError = "Ollama أعاد استجابة فارغة";
      return null;
    }

    lastError = null;
    return content;
  }

  return null;
}


async function completeGoogle(env, prompt, image) {
 const apiKey = configValue(env, "GOOGLE_API_KEY", "").trim();
const model = configValue(env, "GOOGLE_MODEL", "gemini-3.5-flash-lite").trim();


  if (!apiKey) {
    lastError = "GOOGLE_API_KEY فارغ";
    warn("GOOGLE_API_KEY is empty. Set it in .env or switch AI_PROVIDER to ollama.");
    return null;
  }

  const parts = [{ text: prompt }];
  if (image) {
    parts.push({
      inlineData: { mimeType: image.mimeType || "image/jpeg", data: image.base64 }
    });
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  log("Google request", { model, hasImage: Boolean(image) });
  const started = Date.now();
  let response;
  try {
    response = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: "application/json" }
        })
      },
      45000
    );
  } catch (error) {
    lastError = `فشل الاتصال بـ Google (${error?.message || error})`;
    warn(`Google fetch failed after ${Date.now() - started}ms`, error);
    return null;
  }

  const bodyText = await response.text();
  log(`Google response ${response.status} in ${Date.now() - started}ms`, preview(bodyText));
 if (!response.ok) {
  let detail = "";
  try { detail = JSON.parse(bodyText)?.error?.message || ""; } catch (_) {}
  lastError = `Google ${response.status}: ${detail.slice(0, 60)}`;
  return null;
}


  let data;
  try {
    data = JSON.parse(bodyText);
  } catch (error) {
    lastError = "Google response was not JSON";
    warn(lastError, error);
    return null;
  }
  lastError = null;
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function fetchImageBase64(url) {
  log("fetching image", url.slice(0, 120));
  const response = await fetchWithTimeout(url, {}, 20000);
  if (!response.ok) throw new Error(`image fetch ${response.status}`);
  const blob = await response.blob();
  const buffer = await blob.arrayBuffer();
  return {
    base64: bytesToBase64(new Uint8Array(buffer)),
    mimeType: blob.type || "image/jpeg"
  };
}

const TEXT_PROMPT = (commentsBatch) => `
أنت نظام ذكاء اصطناعي لتقييم التعليقات العربية والسورية من حيث التنمر، العنصرية، التعميم، أو السخرية الجارحة.
قيّم كل تعليق وأعد JSON فقط بهذا الشكل:
{"items":[{"id":0,"score":1,"reason":"سبب مختصر في2 كلمات"}]}
حيث score رقم صحيح من 1 إلى 10 (10 شديد السوء) ويجب أن يطابق id كل عنصر في المدخلات.
التعليقات: ${JSON.stringify(commentsBatch)}
`;

const IMAGE_PROMPT = `قيّم هذه الصورة المرفقة في تعليق على فيسبوك (ميم أو لقطة شاشة) من حيث التنمر، العنصرية، السخرية الجارحة، أو المحتوى المسيء. أجب بصيغة JSON فقط: {"score":1,"reason":"سبب مختصر في 2 كلمات"} حيث score رقم صحيح من 1 إلى 10.`;

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // 1. معالجة طلبات تقييم دفعات النصوص (مطابقة لـ action: "evaluateBatch")
  if (request.action === "evaluateBatch" || request.action === "analyzeBatch" || Array.isArray(request.comments)) {
    const comments = request.comments || request.batch || [];
    (async () => {
      try {
        const raw = await complete(TEXT_PROMPT(comments), null, BATCH_SCHEMA);
        if (!raw) {
          sendResponse({ ok: false, result: null, error: lastError || "فشل الاتصال بالذكاء الاصطناعي" });
          return;
        }
        const parsed = parseModelJson(raw);
        const items = asBatch(parsed, comments.length);
        // إرسال النتيجة في كل الحقول المحتملة (result, items, results) لضمان قراءتها في askModel
        sendResponse({ ok: true, result: items, items, results: items, error: null });
      } catch (err) {
        sendResponse({ ok: false, result: null, error: err?.message || String(err) });
      }
    })();
    return true;
  }

  // 2. معالجة طلبات فحص الصور
  if (request.action === "evaluateImage" || request.action === "analyzeImage" || request.imageUrl) {
    const imgUrl = request.imageUrl || request.url;
    (async () => {
      try {
        const imgData = await fetchImageBase64(imgUrl);
        const imgPrompt = 'قيّم هذه الصورة من حيث التنمر أو العنصرية أو المحتوى المسيء. أعد JSON فقط: {"score": رقم من 1 إلى 10, "reason": "سبب من كلمتين"}';
        const raw = await complete(imgPrompt, imgData, SCORE_SCHEMA);
        if (!raw) {
          sendResponse({ ok: false, result: null, error: lastError || "تعذر فحص الصورة" });
          return;
        }
        const parsed = parseModelJson(raw);
        const scoreObj = asScore(parsed);
        sendResponse({ ok: true, result: scoreObj, ...scoreObj, error: null });
      } catch (err) {
        sendResponse({ ok: false, result: null, error: err?.message || String(err) });
      }
    })();
    return true;
  }

  // 3. مسار جلب الصورة كـ Base64
  if (request.action === "fetchImageBase64") {
    fetchImageBase64(request.url)
      .then((res) => sendResponse(res))
      .catch(() => sendResponse({ error: true }));
    return true;
  }
});



