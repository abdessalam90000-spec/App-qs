module.exports = {
  apps: [
    {
      name: 'istishara',
      script: 'npx',
      args: 'wrangler pages dev dist --ip 0.0.0.0 --port 3000 --d1=DB --compatibility-date=2024-11-01',
      env: { NODE_ENV: 'development', PORT: 3000 },
      watch: false,
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '512M',
    },
  ],
}
