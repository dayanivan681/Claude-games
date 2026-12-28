// The rooms server on this computer, for testing: node local.mjs   (then open the game with ?relay=ws://localhost:8787)
// LIFE=20 hangs up every call after 20 s, as the real one does after 5 minutes.
import server from './api/ws.js';
const PORT = +process.env.PORT || 8787, LIFE = +process.env.LIFE || 0;
if (LIFE) server.on('upgrade', (req, socket) => setTimeout(() => socket.destroy(), LIFE * 1000));
server.listen(PORT, () => console.log(`salas en ws://localhost:${PORT}`));
