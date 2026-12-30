document.addEventListener("DOMContentLoaded", () => {
    const btn = document.getElementById("toggleLangBtn");
    const ar = document.getElementById("arContent");
    const en = document.getElementById("enContent");
    const title = document.getElementById("pageTitle");
  
    btn.addEventListener("click", () => {
      const isAr = !ar.classList.contains("hidden");
      if (isAr) {
        ar.classList.add("hidden");
        en.classList.remove("hidden");
        document.documentElement.dir = "ltr";
        document.documentElement.lang = "en";
        title.textContent = "🛡️ SafeComment AI User Guide";
        btn.textContent = "العربية 🌐";
      } else {
        en.classList.add("hidden");
        ar.classList.remove("hidden");
        document.documentElement.dir = "rtl";
        document.documentElement.lang = "ar";
        title.textContent = "🛡️ دليل استخدام SafeComment AI";
        btn.textContent = "English 🌐";
      }
    });
  });
  