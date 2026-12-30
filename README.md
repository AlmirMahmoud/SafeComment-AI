# 🛡️ SafeComment AI — Real-Time Arabic Hate Speech & Bullying Detector

An AI-powered Google Chrome extension designed to analyze Arabic posts and comments (with specialized support for Syrian and Levantine dialects) on Facebook in real time, detecting bullying, harsh sarcasm, generalization, and hate speech while browsing.

---

## ✨ Key Features
* **Deep Dialect Understanding:** Accurately distinguishes between harmless local humor, prayers/sympathy, constructive criticism, and genuine verbal abuse.
* **Flexible BYOK Architecture (Bring Your Own Key):** Switch seamlessly between fast cloud inference using your own **Google Gemini API key**, or 100% free offline inference locally via **Ollama**.
* **Automatic Non-Arabic Filtering:** Automatically skips non-Arabic posts (German, English, etc.) to save compute resources and avoid false positives.
* **Human-in-the-Loop Feedback:** Includes one-click **Undo (`✖`)** and **Manual Labeling (`⚑`)** buttons to override false flags and collect clean feedback data for future model iterations.

---

## 🚀 Installation in Google Chrome
1. Download and extract the extension folder to your computer.
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the extracted extension folder.
5. The SafeComment AI shield icon 🛡️ will appear in your browser toolbar.

---

## ⚙️ AI Engine Setup (One-Step Configuration)
Click the extension icon 🛡️ in your browser toolbar to open the control panel and choose one of the two engines:

### Option 1: Google Gemini Cloud (Fastest & Recommended)
1. Get a free API key from **Google AI Studio**.
2. In the extension popup, select **Google Gemini Cloud** from the provider dropdown.
3. Paste your API key into the key field and click **Save & Apply Settings**.

### Option 2: Local Offline Mode via Ollama (Free & Private)
1. Install **Ollama** on your machine and load the custom fine-tuned model (`syria-moderator-v3`).
2. Ensure Ollama allows extension origins (`OLLAMA_ORIGINS=chrome-extension://*`).
3. In the extension popup, select **Local Model (Ollama)** and click **Save & Apply Settings**.

---

## 🧭 How It Works on Facebook
* **Automatic Scanning:** As you scroll through Facebook, Arabic comments are evaluated automatically. Normal comments remain untouched, while toxic comments (score `6/10` or higher) are highlighted with a badge showing the severity score and a brief reason.
* **Undo Button (`✖`):** If a normal comment is falsely flagged, click Undo to clear the badge and prevent the extension from re-evaluating it.
* **Manual Training Button (`⚑`):** Allows you to manually label any comment and save it to your local dataset log for future fine-tuning.

---

## 🔒 Privacy & Security
* All preferences and API keys are stored strictly inside your browser's local storage (`chrome.storage.local`) and are never transmitted to any third-party server other than the AI provider you explicitly select.


-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------


# 🛡️ SafeComment AI — رادار رصد التعليقات المسيئة وخطاب الكراهية

إضافة ذكية لمتصفح Google Chrome تعمل بالذكاء الاصطناعي لفحص التعليقات والمنشورات العربية (مع دعم متقدم للهجة السورية واللهجات المحلية) على فيسبوك، ورصد التنمر، السخرية الجارحة، التعميم، وخطاب الكراهية لحظياً أثناء التصفح.

---

## ✨ أبرز المميزات
* **فهم عميق للهجات العربية:** تمييز دقيق بين المزاح الشعبي البريء، الدعاء، النقد العادي، وبين التنمر أو الإساءة الحقيقية.
* **مرونة كاملة في التشغيل (BYOK):** يمكنك الاختيار بين التشغيل السحابي السريع باستخدام مفتاح **Google Gemini** الخاص بك، أو التشغيل المحلي المجاني 100% دون إنترنت عبر **Ollama**.
* **تصفية تلقائية للغات الأجنبية:** تتجاهل الأداة المنشورات غير العربية (الألمانية، الإنجليزية، إلخ) لتوفير الموارد ومنع التقييمات الخاطئة.
* **تفاعل وتصحيح يدوي:** إمكانية التراجع عن أي تقييم أو تصحيحه يدوياً بضغطة زر لبناء قاعدة بيانات تحسّن دقة النموذج مستقبلاً.

---

## 🚀 طريقة التثبيت في متصفح Google Chrome
1. حمّل مجلد الإضافة وفك الضغط عنه على جهازك.
2. افتح متصفح Chrome واكتب في شريط العنوان: `chrome://extensions/` ثم اضغط **Enter**.
3. فعّل خيار **وضع المطوّر (Developer mode)** في أعلى يمين الصفحة.
4. اضغط على زر **تحميل إضافة غير مضغوطة (Load unpacked)** واختر مجلد الإضافة.
5. ستظهر أيقونة الإضافة 🛡️ في شريط المتصفح العلوي.

---

## ⚙️ إعداد محرك الذكاء الاصطناعي (خطوة واحدة)
اضغط على أيقونة الإضافة 🛡️ في المتصفح لفتح لوحة التحكم، واختر أحد الخيارين:

### الخيار الأول: سحابة Google Gemini (الأسهل والأسرع — موصى به)
1. احصل على مفتاح API مجاني من منصة **Google AI Studio**.
2. من قائمة المحركات في الإضافة، اختر **سحابة Google Gemini**.
3. الصق مفتاحك في الحقل المخصص واضغط على **حفظ وتطبيق الإعدادات**.

### الخيار الثاني: التشغيل المحلي عبر Ollama (مجاني وبدون إنترنت)
1. ثبّت برنامج **Ollama** على جهازك وحمّل النموذج المخصص (`syria-moderator-v3`).
2. تأكد من تشغيل Ollama مع السماح باتصال الإضافة (`OLLAMA_ORIGINS=chrome-extension://*`).
3. من قائمة المحركات في الإضافة، اختر **النموذج المحلي (Ollama)** واضغط **حفظ وتطبيق الإعدادات**.

---

## 🧭 كيفية الاستخدام أثناء تصفح فيسبوك
* **التقييم التلقائي:** بمجرد تصفحك لفيسبوك، تفحص الأداة التعليقات العربية تلقائياً؛ التعليقات السليمة تبقى كما هي، بينما يتم تمييز التعليقات المسيئة (درجة 6/10 فأكثر) بشارة توضح درجة الإساءة والسبب باختصار.
* **زر التراجع (`✖ تراجع`):** إذا أخطأ النموذج وقيّم تعليقاً عادياً كسلبي، اضغط على زر التراجع لإزالة التنبيه ومنع إعادة فحصه.
* **زر التعليم اليدوي (`⚑`):** يتيح لك تقييم أي تعليق يدوياً وحفظه في سجل البيانات لتحسين الإصدارات القادمة.

---

## 🔒 الخصوصية والأمان
* جميع إعداداتك ومفاتيح الـ API الخاصة بك تُحفظ محلياً داخل ذاكرة متصفحك فقط (`chrome.storage.local`) ولا تُرسل إلى أي خادم خارجي سوى مزود الذكاء الاصطناعي الذي تختاره بنفسك.
