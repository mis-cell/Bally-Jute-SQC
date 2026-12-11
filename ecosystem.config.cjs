// ==============================================================================
// PM2 Ecosystem Configuration for SQC Management System
// Port          : 3001 (override via .env)
// Auto-restart with exponential backoff so crash loops never starve other apps
// ==============================================================================

module.exports = {
  apps: [
    {
      name: 'sqc-server',
      script: './server.cjs',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_restarts: 10,
      min_uptime: '10s',
      exp_backoff_restart_delay: 2000,
      restart_delay: 2000,
      kill_timeout: 5000,
      listen_timeout: 8000,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: process.env.PORT || 3001,
        DB_HOST: process.env.DB_HOST || '127.0.0.1',
        DB_PORT: process.env.DB_PORT || 5432,
        DB_NAME: process.env.DB_NAME || 'SQC',
        DB_USER: process.env.DB_USER || 'postgres',
        DB_PASSWORD: process.env.DB_PASSWORD || 'postgres',
      },
      error_file: './logs/sqc-error.log',
      out_file: './logs/sqc-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    },
  ],
};
