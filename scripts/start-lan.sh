#!/usr/bin/env bash
# تشغيل المكتب على الشبكة المحلية (بدون إنترنت)
set -e
cd "$(dirname "$0")/.."
IP=$(hostname -I 2>/dev/null | awk '{print $1}')
echo "== بناء التطبيق =="
npm run build
echo ""
echo "== التطبيق يعمل على الشبكة المحلية =="
echo "   من هذا الجهاز :  http://localhost:3000"
echo "   من أي جهاز في الشبكة: http://${IP:-<IP-الجهاز>}:3000"
echo ""
echo "افتح المنفذ 3000 في جدار الحماية إن لزم. أوقف بـ Ctrl+C"
exec npx wrangler pages dev dist --ip 0.0.0.0 --port 3000 --d1=DB
