# Blocky Royale – image cho Render (runtime Docker) hoặc bất kỳ máy chủ Docker nào.
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
# Server không dùng thư viện ngoài nên không cần npm install.
COPY package.json server.js index.html ./
# Render tự đặt biến PORT (mặc định 10000); server.js đọc biến này.
EXPOSE 10000
USER node
CMD ["node", "server.js"]
