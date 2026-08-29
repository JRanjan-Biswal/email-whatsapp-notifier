module.exports = {
  apps: [
    {
      name: 'email-whatsapp-notifier',
      script: 'src/index.js',
      cwd: '/home/ubuntu/email-whatsapp-notifier',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '1200M',
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
