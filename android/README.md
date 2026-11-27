# بناء تطبيق أندرويد (TWA)

هذا المجلد يحوي إعداد **Trusted Web Activity** لتحويل موقع الاستشارات إلى تطبيق أندرويد حقيقي
يُثبَّت من Google Play أو بصيغة APK.

## الطريقة السريعة: GitHub Actions (لا تحتاج تثبيت شيء على جهازك)

1. ارفع المشروع إلى GitHub.
2. أضف ملف التوقيع كـ Secret باسم `ANDROID_KEYSTORE_BASE64`
   (مخرَج الأمر: `base64 -w0 release.keystore`).
3. أضف السِّر `ANDROID_KEYSTORE_PASSWORD` و `ANDROID_KEY_ALIAS` و `ANDROID_KEY_PASSWORD`.
4. شغّل الـWorkflow باسم **Android Build** → حمّل `app-release.apk` و `app-release.aab`.

> إن لم تُضِف أي سر، يبني الـWorkflow نسخة **debug APK** قابلة للتثبيت مباشرة للتجربة.

## الطريقة المحلية

```bash
npm i -g @bubblewrap/cli
cd android
bubblewrap init --manifest ./twa-manifest.json
bubblewrap build
```

## Digital Asset Links (مهم لعرض التطبيق بدون شريط URL)

بعد الحصول على بصمة SHA-256 من التوقيع:

```bash
keytool -list -v -keystore release.keystore -alias istishara
```

ضع البصمة في `public/static/.well-known/assetlinks.json` (هناك ملف نموذج جاهز)
وأعد النشر. بدون هذه الخطوة يفتح التطبيق مع شريط عنوان المتصفح.
