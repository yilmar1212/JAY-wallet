# Imagen del backend de JAY-wallet
# Construir:  docker build -t jay-wallet-api .
# Ejecutar:   docker run -p 3000:3000 --env-file .env jay-wallet-api
FROM node:22-alpine

# Modo producción: npm no instala las dependencias de desarrollo (Jest, Supertest)
ENV NODE_ENV=production
WORKDIR /app

# Primero solo package*.json: si no cambian, Docker reutiliza la capa de dependencias
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# No correr como root dentro del contenedor
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://localhost:3000/api/health || exit 1

CMD ["npm", "start"]
