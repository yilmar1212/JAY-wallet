// Protección: ninguna prueba debe conectarse a la base de datos real (Neon).
// Se ejecuta antes de cada archivo de pruebas (jest.setupFiles en package.json).
// db.js carga el .env con dotenv, pero dotenv no reemplaza variables que ya existen:
// así, si un módulo llegara a usar el pool real por error, apunta a un puerto cerrado y falla
// en vez de leer o escribir datos reales.
process.env.DATABASE_URL = 'postgresql://pruebas:pruebas@127.0.0.1:9/no_usar_en_pruebas';
