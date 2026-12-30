document.addEventListener("DOMContentLoaded", () => {
  const providerSelect = document.getElementById("aiProviderSelect");
  const apiKeyInput = document.getElementById("userApiKeyInput");
  const autoBlurCheckbox = document.getElementById("autoBlurCheckbox");
  const saveBtn = document.getElementById("saveSettingsBtn");
  const statusDiv = document.getElementById("settingsStatus");
  const toxicCountEl = document.getElementById("toxicCount");
  const resetCountBtn = document.getElementById("resetCountBtn");

  let savedKeys = { google: "", groq: "" };

  function updatePlaceholder(provider) {
    apiKeyInput.value = savedKeys[provider] || "";
    apiKeyInput.placeholder = provider === "google"
      ? "أدخل مفتاح Gemini (AIzaSy...)"
      : "أدخل مفتاح Groq (gsk_...)";
  }

  chrome.storage.local.get(["userProvider", "geminiApiKey", "groqApiKey", "autoBlurToxic", "detectedCount"], (res) => {
    const provider = res.userProvider && res.userProvider !== "ollama" ? res.userProvider : "google";
    savedKeys.google = res.geminiApiKey || "";
    savedKeys.groq = res.groqApiKey || "";

    providerSelect.value = provider;
    autoBlurCheckbox.checked = Boolean(res.autoBlurToxic);
    updatePlaceholder(provider);
    toxicCountEl.textContent = Number(res.detectedCount) || 0;
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.detectedCount) {
      toxicCountEl.textContent = Number(changes.detectedCount.newValue) || 0;
    }
  });

  providerSelect.addEventListener("change", (e) => {
    updatePlaceholder(e.target.value);
  });

  saveBtn.addEventListener("click", () => {
    const currentProvider = providerSelect.value;
    savedKeys[currentProvider] = apiKeyInput.value.trim();

    chrome.storage.local.set({
      userProvider: currentProvider,
      geminiApiKey: savedKeys.google,
      groqApiKey: savedKeys.groq,
      autoBlurToxic: autoBlurCheckbox.checked
    }, () => {
      statusDiv.textContent = "✅ تم حفظ المفتاح والإعدادات بنجاح!";
      setTimeout(() => { statusDiv.textContent = ""; }, 3000);
    });
  });

  resetCountBtn.addEventListener("click", () => {
    chrome.storage.local.set({ detectedCount: 0 }, () => {
      toxicCountEl.textContent = 0;
    });
  });
});
