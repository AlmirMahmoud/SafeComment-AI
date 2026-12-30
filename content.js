if (window.location.hostname.includes("facebook.com")) {
  const TAG = "[SafeComment]";
  const log = (...args) => console.log(TAG, ...args);
  const warn = (...args) => console.warn(TAG, ...args);

  log("content script loaded", window.location.href);

  function setStatus(text, busy) {
    let bar = document.getElementById("safecomment-status");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "safecomment-status";
      bar.className = "safecomment-status";
      document.documentElement.appendChild(bar);
    }
    bar.classList.toggle("is-busy", Boolean(busy));
    bar.textContent = text;
  }

  function getCleanCommentText(el) {
    const btn = el.querySelector(".ai-miss-btn");
    const panel = el.querySelector(".ai-trainer-panel");
    const btnParent = btn?.parentNode;
    const panelParent = panel?.parentNode;
    if (btn) btn.remove();
    if (panel) panel.remove();
    const text = (el.innerText || "").trim();
    if (btn && btnParent) btnParent.appendChild(btn);
    if (panel && panelParent) panelParent.appendChild(panel);
    return text;
  }

  function pendingWrapper(el) {
    const prev = el.previousElementSibling;
    if (prev && prev.classList.contains("ai-pending-wrapper")) return prev;
    return null;
  }

  function showPending(el, label) {
    if (!el.parentNode || el.dataset.scored === "true") return;
    let wrapper = pendingWrapper(el);
    if (!wrapper) {
      wrapper = document.createElement("div");
      wrapper.className = "ai-badge-wrapper ai-pending-wrapper";
      const badge = document.createElement("span");
      badge.className = "ai-rating-tag tag-pending";
      wrapper.appendChild(badge);
      el.parentNode.insertBefore(wrapper, el);
    }
    wrapper.querySelector(".tag-pending").textContent = label;
    if (el.tagName !== "IMG") {
      attachTrainerMissedButton(el);
      el.querySelector(".ai-miss-btn")?.classList.add("is-visible");
    }
  }

  function clearPending(el) {
    pendingWrapper(el)?.remove();
    el.querySelector?.(".ai-miss-btn")?.classList.remove("is-visible");
  }

  setStatus("🛡️ الرادار يعمل — جاري البحث عن التعليقات", true);

  function askModel(message) {
    const started = performance.now();
    return new Promise((resolve) => {
      if (!chrome.runtime?.id) {
        warn("extension context is gone; reload the Facebook tab");
        return resolve({ result: null, error: "أعد تحميل صفحة فيسبوك" });
      }
      try {
        log("send", message.action, message.comments ? `${message.comments.length} comments` : message.url);
        chrome.runtime.sendMessage(message, (response) => {
          const ms = Math.round(performance.now() - started);
          if (chrome.runtime.lastError) {
            const errMsg = chrome.runtime.lastError.message;
            warn(`send ${message.action} failed after ${ms}ms:`, errMsg);
            return resolve({ result: null, error: errMsg });
          }
          log(`recv ${message.action} in ${ms}ms`, response?.result ?? null, response?.error ?? "");
          resolve({
            result: response?.result ?? null,
            error: response?.error ?? null
          });
        });
      } catch (e) {
        warn("send threw:", e);
        resolve({ result: null, error: String(e?.message || e) });
      }
    });
  }

function saveToxicLog(content, score) {
  if (Number(score) < 6 || !chrome.runtime?.id) return;
  chrome.storage.local.get(["detectedCount"], (res) => {
    const next = (Number(res.detectedCount) || 0) + 1;
    chrome.storage.local.set({ detectedCount: next });
  });
}

function removeToxicLog() {
  if (!chrome.runtime?.id) return;
  chrome.storage.local.get(["detectedCount"], (res) => {
    const next = Math.max(0, (Number(res.detectedCount) || 0) - 1);
    chrome.storage.local.set({ detectedCount: next });
  });
}


  function evaluateBatchWithAI(commentsBatch) {
    return askModel({ action: "evaluateBatch", comments: commentsBatch });
  }
  function evaluateImageWithAI(imageUrl) {
    return askModel({ action: "evaluateImage", url: imageUrl });
  }
  
  function attachBadgeAndButton(targetElement, score, reason, isImage = false, source = "ذكاء اصطناعي") {
    const numericScore = Math.max(1, Math.min(10, Number(score) || 0));
    const container = targetElement.closest('div[role="article"]') || targetElement;

    const prev = targetElement.previousElementSibling;
    if (prev && prev.classList.contains("ai-badge-wrapper") && !prev.classList.contains("ai-pending-wrapper")) {
      prev.remove();
    }

    const wrapper = document.createElement("div");
    wrapper.className = "ai-badge-wrapper";

    const badge = document.createElement("span");
    badge.className = "ai-rating-tag";

    if (numericScore >= 8) {
      container.classList.add("comment-toxic-high");
      if (isImage) targetElement.classList.add("img-toxic-high");
      else targetElement.classList.add("text-toxic-high");

      badge.classList.add("tag-danger");
      badge.innerText = `🔴 ${isImage ? "صورة مسيئة" : "تقييم سلبي"} (${numericScore}/10) - ${reason}`;
    } else {
      container.classList.add("comment-toxic-medium");
      if (isImage) targetElement.classList.add("img-toxic-medium");
      else targetElement.classList.add("text-toxic-medium");

      badge.classList.add("tag-warn");
      badge.innerText = `🟠 ${isImage ? "تنبيه صورة" : "تنبيه"} (${numericScore}/10) - ${reason}`;
    }

    // زر إخفاء / طمس المحتوى المسيء لحماية عين المستخدم
    const hideBtn = document.createElement("button");
    hideBtn.className = "ai-undo-btn";
    hideBtn.style.marginInlineStart = "4px";
    let isHidden = false;

    function applyBlurState(hidden) {
      isHidden = hidden;
      if (isHidden) {
        targetElement.classList.add("ai-blurred-content");
        hideBtn.innerText = "👁️ إظهار";
      } else {
        targetElement.classList.remove("ai-blurred-content");
        hideBtn.innerText = "👁️ إخفاء";
      }
    }

    applyBlurState(false);

    // تفعيل الطمس التلقائي فور الرصد إذا كان الخيار مفعّلاً
    chrome.storage.local.get(["autoBlurToxic"], (res) => {
      if (res && res.autoBlurToxic) {
        applyBlurState(true);
      }
    });

    // تحديث حالة الطمس لحظياً على الصفحة إذا غيّرت الخيار من النافذة المنبثقة
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.autoBlurToxic) {
        applyBlurState(Boolean(changes.autoBlurToxic.newValue));
      }
    });


    hideBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      applyBlurState(!isHidden);
    });

    const logContent = isImage ? targetElement.src : getCleanCommentText(targetElement);

    const undoBtn = document.createElement("button");
    undoBtn.className = "ai-undo-btn";
    undoBtn.innerText = "✖ تجاهل";
    undoBtn.title = "إخفاء هذا التنبيه";

    undoBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();

      applyBlurState(false);
      container.classList.remove("comment-toxic-high", "comment-toxic-medium");
      targetElement.classList.remove("text-toxic-high", "text-toxic-medium", "img-toxic-high", "img-toxic-medium");
      wrapper.remove();

      removeToxicLog();

      if (!isImage) {
        targetElement.dataset.scored = "true";
        targetElement.dataset.evaluated = "true";
        targetElement.dataset.manualOverride = "true";
      }
    });

    clearPending(targetElement);
    targetElement.dataset.scored = "true";

    wrapper.appendChild(badge);
    wrapper.appendChild(hideBtn);
    wrapper.appendChild(undoBtn);
    targetElement.parentNode.insertBefore(wrapper, targetElement);

    saveToxicLog(logContent, numericScore);
  }


  function attachTrainerMissedButton(el) {
   return;
    if (el.dataset.hasTrainerBtn === "true") return;
    el.dataset.hasTrainerBtn = "true";

    const missBtn = document.createElement("button");
    missBtn.className = "ai-miss-btn";
    missBtn.innerText = "⚑ تعليم النموذج";
    missBtn.title = "اضغط هنا إذا كان هذا التعليق مسيئاً وفات النموذج";

    missBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();

      if (el.parentNode.querySelector(".ai-trainer-panel")) return;

      const panel = document.createElement("div");
      panel.className = "ai-trainer-panel";
      panel.innerHTML = `
        <select class="ai-score-select">
      <!-- قائمة الدرجات المحدثة (تشمل الإيجابي والسلبي) -->
      <option value="1">1 - إيجابي / دعاء / محترم</option>
      <option value="2">2 - مزاح بريء / طبيعي</option>
      <option value="3">3 - نقد عادي غير جارح</option>
      <option value="6">6 - سخرية خفيفة</option>
      <option value="8" selected>8 - تنمر أو تعميم</option>
      <option value="10">10 - إساءة شديدة أو كراهية</option>

        </select>
        <select class="ai-reason-select">
<!-- قائمة الأسباب المحدثة -->
      <option value="دعاء أو تعاطف">دعاء أو تعاطف</option>
      <option value="مديح وتقدير">مديح وتقدير</option>
      <option value="مزاح شعبي بريء">مزاح شعبي بريء</option>
      <option value="تورية وسخرية محلية">تورية وسخرية محلية</option>
      <option value="تنمر على الشكل أو اللهجة">تنمر على الشكل أو اللهجة</option>
      <option value="تعميم عنصري">تعميم عنصري</option>

        </select>
        <button class="ai-trainer-save">حفظ للتدريب</button>
        <button class="ai-trainer-cancel">إلغاء</button>
      `;

      panel.addEventListener("click", (ev) => ev.stopPropagation());

      panel.querySelector(".ai-trainer-cancel").addEventListener("click", () => {
        panel.remove();
      });

      panel.querySelector(".ai-trainer-save").addEventListener("click", () => {
        const selectedScore = parseInt(panel.querySelector(".ai-score-select").value, 10);
        const selectedReason = panel.querySelector(".ai-reason-select").value;

        panel.remove();
        missBtn.remove();
        attachBadgeAndButton(el, selectedScore, selectedReason, false, "تدريب بشري (مدرب)");
      });

      el.parentNode.appendChild(panel);
    });

    el.appendChild(missBtn);
  }

  function isLikelyCommentNode(el) {
    if (el.dataset.manualOverride === "true" || el.closest('[data-manual-override="true"]')) {
      return false;
    }
    
    if (el.parentElement?.closest('div[dir="auto"]')) return false;
    if (el.closest('button, [role="button"], nav, form')) return false;

    const text = getCleanCommentText(el);
    if (text.length < 5) return false;

    // التحقق من أن النص عربي فعلاً (حساب نسبة الحروف العربية في النص)
    const arabicChars = (text.match(/[\u0600-\u06FF]/g) || []).length;
    if (arabicChars < 3 || (arabicChars / text.length) < 0.3) {
      return false; // تجاهل المنشورات والتعليقات الألمانية والإنجليزية تماماً
    }

    return true;
  }

  let isScanning = false;
  let scanCount = 0;
  let scanLimits = { batchLimit: 5, imageLimit: 0, intervalMs: 3000, label: "ollama" };

  function loadScanLimits() {
    return new Promise((resolve) => {
      if (!chrome.runtime?.id) {
        resolve({ batchLimit: 5, imageLimit: 0, intervalMs: 5000, label: "fallback" });
        return;
      }
      chrome.runtime.sendMessage({ action: "getSettings" }, (response) => {
        if (chrome.runtime.lastError || !response) {
          warn("getSettings failed:", chrome.runtime.lastError?.message || "no response");
          resolve({ batchLimit: 5, imageLimit: 0, intervalMs: 4000, label: "sw-retry: images=0" });
          return;
        }
        const enableImages = response.enableImages === true;
        if (response.provider !== "ollama") {
          resolve({
            batchLimit: 4,
            imageLimit: enableImages ? 1 : 0,
            intervalMs: 5000,
            label: `google caps: 10 comments, ${enableImages ? 1 : 0} image, 5s`
          });
          return;
        }
        resolve({
          batchLimit: 5,
          imageLimit: enableImages ? 1 : 0,
          intervalMs: 3000,
          label: `ollama: batch=5, images=${enableImages ? 1 : 0}, scan every 3s`
        });
      });
    });
  }

  async function scanCommentsAndImages() {
    if (!chrome.runtime?.id) {
      warn("scan skipped: extension context is gone; reload the Facebook tab");
      return false;
    }
    if (isScanning) {
      log("scan skipped: previous scan still running");
      return true;
    }
    isScanning = true;
    scanCount += 1;
    let hadError = false;

    try {
      const allTextElements = Array.from(document.querySelectorAll('div[role="article"] div[dir="auto"]')).filter(isLikelyCommentNode);
      const batchToEvaluate = [];
      const elementMap = {};
      let skippedShort = 0;
      let skippedDone = 0;
      let waiting = 0;

      for (const el of allTextElements) {
        if (el.dataset.scored === "true") continue;
        if (el.dataset.evaluated === "true") {
          skippedDone += 1;
          continue;
        }
        const text = getCleanCommentText(el);
        if (text.length < 5) {
          skippedShort += 1;
          continue;
        }
        waiting += 1;
        showPending(el, "⏳ في الانتظار");
        if (batchToEvaluate.length >= scanLimits.batchLimit) continue;

        const id = batchToEvaluate.length;
        el.dataset.evaluated = "true";
        batchToEvaluate.push({ id, text });
        elementMap[id] = el;
        showPending(el, "⏳ جاري التقييم…");
      }

      setStatus(
        batchToEvaluate.length > 0
          ? `🛡️ الرادار يعمل — تقييم ${batchToEvaluate.length} تعليق${waiting > batchToEvaluate.length ? `، ${waiting - batchToEvaluate.length} بالانتظار` : ""}`
          : waiting > 0
            ? `🛡️ الرادار يعمل — ${waiting} تعليق بانتظار الدور`
            : "🛡️ الرادار يعمل — لا تعليقات جديدة",
        batchToEvaluate.length > 0 || waiting > 0
      );

      log(
        `scan #${scanCount}: text nodes=${allTextElements.length}`,
        `new=${batchToEvaluate.length}`,
        `already=${skippedDone}`,
        `short=${skippedShort}`
      );

      if (batchToEvaluate.length > 0) {
        const { result: results, error } = await evaluateBatchWithAI(batchToEvaluate);
        if (results && Array.isArray(results)) {
          const seen = new Set();
          for (const res of results) {
            const numericId = Number(res?.id);
            const el = elementMap[numericId];
            if (!el) {
              warn("result id has no element", res);
              continue;
            }
            seen.add(numericId);
            const score = Number(res.score);
            if (!Number.isFinite(score)) {
              warn("invalid score for comment", res);
              delete el.dataset.evaluated;
              showPending(el, "⏳ إعادة المحاولة…");
              continue;
            }
            log(`comment #${numericId} score=${score} reason=${res.reason}`);

           if (score >= 6) {
              attachBadgeAndButton(el, score, res.reason || "محتوى سلبي", false, "ذكاء اصطناعي");
            } else {
              clearPending(el);
              el.dataset.scored = "true";
              attachTrainerMissedButton(el);
              saveToxicLog(getCleanCommentText(el), score, res.reason || "تعليق عادي أو إيجابي", false, "ذكاء اصطناعي");

            }
          }
          setStatus(`🛡️ الرادار يعمل — اكتمل فحص ${results.length} تعليق`, false);
          for (const [id, el] of Object.entries(elementMap)) {
            if (!seen.has(Number(id)) && el.dataset.scored !== "true") {
              warn(`no score for comment #${id}; it will be retried`, getCleanCommentText(el).slice(0, 60));
              delete el.dataset.evaluated;
              showPending(el, "⏳ إعادة المحاولة…");
            }
          }
        } else {
          hadError = true;
          warn("batch returned no scores:", error || results);
          setStatus(`🛡️ تعذر التقييم: ${error || "ستُعاد المحاولة"}`, true);
          Object.values(elementMap).forEach((el) => {
            if (el.dataset.scored !== "true") {
              delete el.dataset.evaluated;
              showPending(el, "⏳ إعادة المحاولة…");
            }
          });
        }
      }
              // === فحص صور التعليقات والـ Memes بالذكاء الاصطناعي ===
      const allCommentImages = Array.from(document.querySelectorAll('div[role="article"] img')).filter((img) => {
        if (img.dataset.scored === "true" || img.dataset.evaluated === "true") return false;
        if (img.closest('button, [role="button"], nav')) return false;
        // استبعاد الصور الشخصية الصغيرة (Avatars) والأيقونات (أقل من 90 بكسل)
        const rect = img.getBoundingClientRect();
        if (rect.width < 90 || rect.height < 90) return false;
        // استبعاد صور منشورات الصور الكبيرة والاكتفاء بصور التعليقات (عرض أقل من 450 بكسل)
        if (rect.width > 450) return false;
        return img.src && img.src.startsWith("https://");
      });

      for (const img of allCommentImages.slice(0, 2)) {
        img.dataset.evaluated = "true";
        showPending(img, "⏳ جاري فحص الصورة…");
        const { result: imgRes } = await evaluateImageWithAI(img.src);
        if (imgRes && Number.isFinite(Number(imgRes.score))) {
          const imgScore = Number(imgRes.score);
          if (imgScore >= 6) {
            attachBadgeAndButton(img, imgScore, imgRes.reason || "صورة مسيئة", true, "ذكاء اصطناعي");
          } else {
            clearPending(img);
            img.dataset.scored = "true";
          }
        } else {
          // السماح بإعادة المحاولة لاحقاً في حال فشل الاتصال المؤقت
          delete img.dataset.evaluated;
          clearPending(img);
        }
      }
      // ====================================================

      if (scanLimits.imageLimit > 0 && !hadError) {
        const allImages = document.querySelectorAll('div[role="article"] img');
        let imageStats = { done: 0, small: 0, badSrc: 0, sent: 0 };
        for (const img of allImages) {
          if (imageStats.sent >= scanLimits.imageLimit) break;
          if (img.dataset.evaluated === "true" || img.dataset.scored === "true") {
            imageStats.done += 1;
            continue;
          }
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          if (w < 120 || h < 120) {
            imageStats.small += 1;
            continue;
          }
          if (!img.src || !img.src.startsWith("http")) {
            imageStats.badSrc += 1;
            continue;
          }

          img.dataset.evaluated = "true";
          imageStats.sent += 1;
          showPending(img, "⏳ جاري فحص الصورة…");
          log("image queued", `${w}x${h}`, img.src.slice(0, 120));

          const { result: imgResult, error: imgError } = await askModel({
            action: "evaluateImageUrl",
            url: img.src
          });
          log("image result", imgResult, imgError || "");
          const score = Number(imgResult?.score);
          if (imgResult && Number.isFinite(score)) {
            if (score >= 5) {
              attachBadgeAndButton(img, score, imgResult.reason || "محتوى مسيء", true, "ذكاء اصطناعي");
            } else {
              clearPending(img);
              img.dataset.scored = "true";
              saveToxicLog(img.src, score, imgResult.reason || "صورة عادية", true, "ذكاء اصطناعي");
            }
          } else {
            hadError = true;
            warn("image returned no score; it will be retried:", imgError);
            delete img.dataset.evaluated;
            showPending(img, "⏳ إعادة فحص الصورة…");
          }
        }
        log(`scan #${scanCount} images: total=${allImages.length}`, imageStats);
      }
    } catch (error) {
      hadError = true;
      warn("scan threw:", error);
    } finally {
      isScanning = false;
    }

    return hadError;
  }

  const visibleComments = Array.from(document.querySelectorAll('div[role="article"] div[dir="auto"]')).filter(isLikelyCommentNode);
  let painted = 0;
  for (const el of visibleComments) {
    showPending(el, "⏳ في الانتظار");
    painted += 1;
  }
  if (painted > 0) setStatus(`🛡️ الرادار يعمل — ${painted} تعليق بانتظار التقييم`, true);

  async function runLoop() {
    const hadError = await scanCommentsAndImages();
    if (!chrome.runtime?.id) return;
    const delay = hadError ? Math.max(scanLimits.intervalMs, 8000) : scanLimits.intervalMs;
    setTimeout(runLoop, delay);
  }

  loadScanLimits().then((limits) => {
    scanLimits = limits;
    log("scan mode", limits.label);
    runLoop();
  });
}