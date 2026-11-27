#!/bin/bash
# إيقاف كل عمليات wrangler/workerd الخاصة بالمشروع بشكل آمن
set +e
# 1) أب عمليات wrangler (cli.js pages dev)
for p in $(ps -eo pid=,args= | grep 'wrangler-dist/cli.js pages dev' | grep -v grep | awk '{print $1}'); do
  kill -9 "$p" 2>/dev/null
done
sleep 1
# 2) أي workerd متبقٍ
for p in $(ps -eo pid=,args= | grep 'workerd serve' | grep -v grep | awk '{print $1}'); do
  kill -9 "$p" 2>/dev/null
done
sleep 1
# 3) المنفذ
fuser -k 3000/tcp 2>/dev/null
sleep 2
if (ss -ltn 2>/dev/null || true) | grep -q ':3000'; then
  echo "BUSY"
else
  echo "PORT FREE"
fi
