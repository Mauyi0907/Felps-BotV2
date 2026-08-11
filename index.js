import makeWASocket, { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers, downloadMediaMessage } from "@whiskeysockets/baileys"
import { Boom } from "@hapi/boom"
import qrcode from "qrcode-terminal"
import QRCode from "qrcode"
import ytdl from "@distube/ytdl-core"
import ytSearch from "yt-search"
import chalk from "chalk"
import ora from "ora"
import terminalImage from "terminal-image"
import fs from "fs"
import pino from "pino"   // 📌 agregado
import sharp from "sharp"           // 🖼️ conversión de imágenes a webp (stickers)
import webp from "node-webpmux"     // 🏷️ metadata (pack/autor) de stickers
import { exec } from "child_process"
import { promisify } from "util"
import path from "path"
import "dotenv/config"              // 🔑 carga variables desde .env (ej. GROQ_API_KEY)
import readline from "readline"     // 💻 para escribir mensajes desde la terminal

const execAsync = promisify(exec)

// 📌 Ruta de ffmpeg: en Ubuntu normalmente ya está en el PATH del sistema (instalado con `sudo apt install ffmpeg`)
process.env.FFMPEG_PATH = process.env.FFMPEG_PATH || '/usr/bin/ffmpeg'

const originalError = console.error
console.error = (...args) => {
    if (args.some(a => typeof a === "string" && a.includes("No matching sessions found for message"))) {
        return // ❌ no mostrar nada
    }
    originalError(...args) // ✅ mostrar otros errores normalmente
}

// 📌 Intro visual en consola
async function mostrarIntro() {
  console.clear()

  const spinner = ora({
    text: chalk.cyan("Iniciando FELPS, espere por favor"),
    spinner: {
      interval: 300,
      frames: [".  ", ".. ", "..."],
    },
  }).start()

  // Simula tiempo de carga (3 seg)
  await new Promise((resolve) => setTimeout(resolve, 3000))
  spinner.succeed(chalk.green("FELPS iniciado correctamente 🚀"))

  // Mostrar pixelart
  try {
    const image = await terminalImage.file("./felps_pixel.png", {
      width: "50%",
    })
    console.log(image)
  } catch (error) {
    console.log(chalk.red("⚠️ No se pudo cargar la imagen de FELPS."))
  }
}

// 📂 Base de datos de usuarios
const usersFile = "./users.json"
let users = {}

// 🔄 Cargar usuarios
if (fs.existsSync(usersFile)) {
    try {
        const data = fs.readFileSync(usersFile, "utf8").trim()
        users = data ? JSON.parse(data) : {}
    } catch (err) {
        console.error("⚠️ Error al leer users.json:", err.message)
        users = {}
        fs.writeFileSync(usersFile, "{}")
    }
} else {
    fs.writeFileSync(usersFile, "{}")
}
// 🔖 Obtener rango según nivel
function getRank(level) {
    if (level < 1) return "👻 Alma"
    if (level < 5) return "🎈 Balloon Boy"
    if (level < 10) return "🐤 Chica"
    if (level < 15) return "🐰 Bonnie"
    if (level < 20) return "🦊 Foxy"
    if (level < 30) return "🐻 Freddy"
    if (level < 40) return "🪢 Springtrap"
    if (level < 50) return "🌑 Nightmare"
    if (level < 70) return "🎪 Circus Baby"
    return "👑 Glitchtrap"
}
//funcion para la tienda de rangos
function hasAccessToGame(user, requiredRank) {
    // ✅ Si es Administrador, tiene acceso a todo
    if (user.rank === "Administrador") {
        return true
    }

    // Si el rango actual por nivel es suficiente
    if (getRank(user.level) === requiredRank) {
        return true
    }

    // Si el usuario tiene inventario y compró el rango
    if (user.inventory && user.inventory.includes(requiredRank)) {
        return true
    }

    // Si no cumple ninguna condición
    return false
}
//Configuraciones
function setAntiLink(groupId, state) {
    // 📌 Asegura que exista el objeto de configuración para el grupo
    if (!economy.groups) economy.groups = {};
    if (!economy.groups[groupId]) economy.groups[groupId] = {};

    // ✅ Guarda el estado
    economy.groups[groupId].antiLink = state;

    // 💾 Guarda en disco
    saveEconomy();
}
//Agregar Warns
function addWarn(jid) {
    ensureUser(jid);                   // ✅ Garantiza que el usuario existe
    if (economy[jid].warns === undefined) economy[jid].warns = 0;
    economy[jid].warns += 1;            // ➕ Suma una advertencia
    saveEconomy();                      // ✅ Guarda economy.json
    return economy[jid].warns;          // Retorna el total de warns
}
//Function para reiniciar warns
function resetWarn(jid) {
    ensureUser(jid);                 // ✅ Garantiza que el usuario existe y tiene el campo warns
    economy[jid].warns = 0;          // Reinicia las advertencias
    saveEconomy();                   // ✅ Guarda economy.json
}
//xp necesario para subir de xp
function getXPRequired(level) {
    if (level < 5) return 100   // Rango "👻 Alma"
    if (level < 10) return 200  // Rango "🎈 Balloon Boy"
    if (level < 20) return 400  // Rango "🐤 Chica"
    if (level < 30) return 600  //Rango Bonnie
    if (level < 40) return 800  // Rango "Foxy"
    if (level < 50) return 1500 // Rango "Freddy"
    if (level < 60) return 2500 // Rango "Golden Freddy"
    return 5000                 // Rangos superiores (Glitchtrap, etc.)
}



//XP necesaria para subir de nivel
function getXPNeeded(level) {
    return 100 + (level * 50) // Ejemplo: cada nivel requiere más XP
}

//Veruficar si existe el usuario 
function ensureUser(jid) {
    if (!economy[jid]) {
        economy[jid] = {
            fazcoins: 0,
            xp: 0,
            level: 0,
            inventory: [],
            role: null,   // 📌 campo existente
            warns: 0      // ✅ nuevo campo para advertencias
        }
    } else {
        if (economy[jid].fazcoins === undefined) economy[jid].fazcoins = 0
        if (economy[jid].xp === undefined) economy[jid].xp = 0
        if (economy[jid].level === undefined) economy[jid].level = 0
        if (!economy[jid].inventory) economy[jid].inventory = []
        if (economy[jid].role === undefined) economy[jid].role = null
        if (economy[jid].warns === undefined) economy[jid].warns = 0   // ✅ asegura warns
    }
}



// Guardar usuarios
function saveUsers() {
    fs.writeFileSync(usersFile, JSON.stringify(users, null, 2))
}

// Verificar si está registrado
function isRegistered(jid) {
    return !!users[jid]
}

// Registrar usuario
function registerUser(jid, name) {
    if (!users[jid]) {
        users[jid] = { 
            name, 
            registeredAt: new Date().toISOString() 
        }
        saveUsers()
        return true
    }
    return false
}
// 📌 Lista ordenada de rangos
const rankOrder = [
    "👻 Alma",
    "🎈 Balloon Boy",
    "🐤 Chica",
    "🐰 Bonnie",
    "🦊 Foxy",
    "🐻 Freddy",
    "🪢 Springtrap",
    "🌑 Nightmare",
    "🎪 Circus Baby",
    "👑 Glitchtrap"
]

//Individuales Chica
const cupcakeRunGames = {}
const luzGames = {}
//Cooperativos Chica
const pizzaRaceGames = {}
const cocinaLocaGames = {}
const sobrevivirNocheGames = {}
//Juegos Individuales Bonnie
const bonnieMusicGames = {}
const bonnieGuitarGames = {}
const bonnieFlashlightGames = {}
//Juegos Cooperativos Bonnie
const bonnieDuoGames = {}
const bonnieBandGames = {}
const bonnieTuneGames = {} 
//Juegos individuales Foxy
const carreraFoxyGames = {}
const tesoroFoxyGames = {}
const emboscadaFoxyGames = {}
//Juegos cooperativos Foxy
const barcoFoxyGames = {}
const cazaFoxyGames = {}
const batallaFoxyGames = {}

const sombrasGames = {}
const campanasGames = {}
//Juegos Cooperativos Freddy
const puertasFreddyGames = {}
const ritualFreddyGames = {}

// Individuales Springtrap
const trampaGames = {}
const secuenciaSpringGames = {}
const repararGames = {}

// Cooperativos Springtrap
const escapeGrupoGames = {}
const cazaSpringGames = {}
const incendioSpringGames = {}








// 🎮 Estado de las partidas de TicTacToe
const tictactoeGames = {}
// 🎮 Estado del minijuego Plushtrap
const plushtrapGames = {}
// 🎮 Estado de las entrevistas
const entrevistasActivas = {}
// 🎮 Estado del minijuego Helado
const heladoGames = {}
//Estado del minijuego Springtrap
const escapeGames = {}
//Estado del minijuego de escondite
const esconditeGames = {}
//Estado del minijuego de Eco
const ecoGames = {}
const ballonRaceGames = {}      // carrera de globos 🎈
const risasDuoGames = {}        // concurso de risas en pareja 🤣
const globosVsFreddyGames = {}  // defender globos de Freddy 🐻

// 💰 Economía
let economy = {}
const economyFile = "./economy.json"

// Lista de grupos permitidos
const gruposFile = "./grupos_permitidos.json"
let gruposPermitidos = []

if (fs.existsSync(gruposFile)) {
    try {
        gruposPermitidos = JSON.parse(fs.readFileSync(gruposFile, "utf8"))
    } catch (e) {
        console.error("Error cargando grupos_permitidos.json", e)
    }
}

function saveGrupos() {
    fs.writeFileSync(gruposFile, JSON.stringify(gruposPermitidos, null, 2))
}

//MODO AUSENTE
const ausenteFile = "./ausente.json"
let ausenteData = { activo: false, hora: null }
let avisosEnviados = new Set()  // Set de JIDs a los que ya se envió el mensaje

if (fs.existsSync(ausenteFile)) {
    try {
        const data = JSON.parse(fs.readFileSync(ausenteFile, "utf8"))
        ausenteData = data.ausente || { activo: false, hora: null }
        avisosEnviados = new Set(data.avisos || [])
    } catch (e) {
        console.error("Error cargando ausente.json", e)
    }
}

function saveAusente() {
    const data = {
        ausente: ausenteData,
        avisos: Array.from(avisosEnviados)
    }
    fs.writeFileSync(ausenteFile, JSON.stringify(data, null, 2))
}
//Lista de dueños
const OWNERS = [
    "96951001444358",  // 👈 solo el número base sin sufijo
    "89460142252195",    // otro dueño
    "254790546288680",
    "46471965605930"
]

function isOwner(jid) {
    return OWNERS.some(owner => 
        jid.startsWith(owner + "@s.whatsapp.net") || 
        jid.startsWith(owner + "@lid")
    )
}


// 🔗 Avatar por defecto
const DEFAULT_AVATAR_URL = "https://i.imgur.com/1XKpA4J.png"

// Cargar economía desde archivo
if (fs.existsSync(economyFile)) {
    try {
        const data = fs.readFileSync(economyFile, "utf8").trim()
        economy = data ? JSON.parse(data) : {}
    } catch (err) {
        console.error("⚠️ Error al leer economy.json:", err.message)
        economy = {}
        fs.writeFileSync(economyFile, "{}")
    }
} else {
    fs.writeFileSync(economyFile, "{}")
}

function saveEconomy() {
    fs.writeFileSync(economyFile, JSON.stringify(economy, null, 2))
}

function getName(sender, msg) {
    if (msg && msg.pushName) return msg.pushName
    if (msg && msg.notify) return msg.notify
    if (sender) return sender.split("@")[0] // fallback
    return "Desconocido"
}


// Emojis de números
const numEmojis = ["1️⃣","2️⃣","3️⃣","4️⃣","5️⃣","6️⃣","7️⃣","8️⃣","9️⃣"]
function renderBoard(board) {
    return `
${board[0]} | ${board[1]} | ${board[2]}
---------
${board[3]} | ${board[4]} | ${board[5]}
---------
${board[6]} | ${board[7]} | ${board[8]}
`
}
function checkWinner(board, player) {
    const winPatterns = [
        [0,1,2], [3,4,5], [6,7,8],
        [0,3,6], [1,4,7], [2,5,8],
        [0,4,8], [2,4,6]
    ]
    return winPatterns.some(pattern => pattern.every(i => board[i] === player))
}

// Función para obtener el oponente
function getOpponent(player) {
    return player === "❌" ? "⭕" : "❌";
}

// Evalúa el tablero: +10 IA gana, -10 humano gana, 0 empate
function evaluate(board) {
    if (checkWinner(board, "⭕")) return 10;   // IA (⭕) gana
    if (checkWinner(board, "❌")) return -10;  // Humano (❌) gana
    return 0; // Empate o no terminado
}

// Algoritmo Minimax
function minimax(board, depth, isMaximizing) {
    const score = evaluate(board);

    // Condiciones terminales
    if (score === 10) return score - depth;
    if (score === -10) return score + depth;
    if (!board.some(cell => cell !== "❌" && cell !== "⭕")) return 0; // Empate

    if (isMaximizing) { // Turno de IA
        let best = -Infinity;
        for (let i = 0; i < 9; i++) {
            if (board[i] !== "❌" && board[i] !== "⭕") {
                board[i] = "⭕";
                best = Math.max(best, minimax(board, depth + 1, false));
                board[i] = numEmojis[i]; // Deshace
            }
        }
        return best;
    } else { // Turno del humano
        let best = Infinity;
        for (let i = 0; i < 9; i++) {
            if (board[i] !== "❌" && board[i] !== "⭕") {
                board[i] = "❌";
                best = Math.min(best, minimax(board, depth + 1, true));
                board[i] = numEmojis[i]; // Deshace
            }
        }
        return best;
    }
}

// Encuentra el mejor movimiento para la IA
function findBestMove(board) {
    let bestVal = -Infinity;
    let bestMove = -1;

    for (let i = 0; i < 9; i++) {
        if (board[i] !== "❌" && board[i] !== "⭕") {
            board[i] = "⭕";
            let moveVal = minimax(board, 0, false);
            board[i] = numEmojis[i];

            if (moveVal > bestVal) {
                bestVal = moveVal;
                bestMove = i;
            }
        }
    }
    return bestMove;
}


//subir automaticamente de nivel.
async function addXP(sender, amount, sock, from) {
    ensureUser(sender)
    const user = economy[sender]

    const oldRank = getRank(user.level) // rango antes de subir
    user.xp += amount

    let leveledUp = false

    while (user.xp >= getXPRequired(user.level)) {
        user.xp -= getXPRequired(user.level)
        user.level++
        leveledUp = true
    }

    // 🔹 Guardar los cambios en economy.json
    saveEconomy()

    if (leveledUp) {
        const newRank = getRank(user.level)

        if (oldRank !== newRank) {
            // 📌 Cambió de rango
            await sock.sendMessage(from, {
                text: `🎉 ¡${getName(sender)} ha subido al *nivel ${user.level}*!\nNuevo rango: *${newRank}*`
            })
        } else {
            // 📌 Solo subió de nivel, sin rango nuevo
            await sock.sendMessage(from, {
                text: `⭐ ¡${getName(sender)} ha subido al *nivel ${user.level}*!`
            })
        }
    }
}



// 🛡️ Resolver avatar
async function resolveAvatarUrl(sock, jid) {
    try {
        const url = await sock.profilePictureUrl(jid, "image")
        if (!url || /i\.ibb\.co/i.test(url)) {
            return DEFAULT_AVATAR_URL
        }
        return url
    } catch {
        return DEFAULT_AVATAR_URL
    }
}
async function sendImageSafe(sock, to, url, caption) {
    try {
        await sock.sendMessage(to, { image: { url }, caption })
    } catch (e) {
        await sock.sendMessage(to, { text: caption })
    }
}

// ===================== 🎨 STICKERS (!s) =====================

// 📂 Carpeta temporal para procesar video/gif → webp
const tmpDir = "./tmp"
if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir)

// 🎥 Convierte un video/gif a webp animado usando ffmpeg (máx 8 segundos)
async function videoToWebpSticker(inputPath, outputPath) {
    const ffmpegPath = process.env.FFMPEG_PATH || "ffmpeg"
    const filtro = "scale=512:512:force_original_aspect_ratio=decrease,fps=15,pad=512:512:-1:-1:color=white@0.0"
    const cmd = `"${ffmpegPath}" -y -i "${inputPath}" -t 8 -vcodec libwebp -vf "${filtro}" -loop 0 -preset default -an -vsync 0 -s 512:512 "${outputPath}"`
    await execAsync(cmd)
}

// 🖼️ Convierte una imagen a webp cuadrado (con fondo transparente)
async function imageToWebpSticker(buffer) {
    return await sharp(buffer)
        .resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp()
        .toBuffer()
}

// 🏷️ Inyecta el nombre del pack y autor como metadata EXIF del sticker
async function addStickerExif(webpBuffer, packname, author) {
    const img = new webp.Image()
    await img.load(webpBuffer)

    const json = {
        "sticker-pack-id": "felps-" + Date.now(),
        "sticker-pack-name": packname,
        "sticker-pack-publisher": author,
        "emojis": ["🤖"]
    }

    const exifAttr = Buffer.from([
        0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00,
        0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00
    ])
    const jsonBuffer = Buffer.from(JSON.stringify(json), "utf8")
    const exif = Buffer.concat([exifAttr, jsonBuffer])
    exif.writeUIntLE(jsonBuffer.length, 14, 4)

    img.exif = exif
    return await img.save(null)
}

// ================================================================

// ===================== 🤖 IA con Groq (!ia y !resumen) =====================

const GROQ_API_KEY = process.env.GROQ_API_KEY
const GROQ_MODEL = "llama-3.3-70b-versatile" // modelo rápido y gratuito en Groq

if (!GROQ_API_KEY) {
    console.log(chalk.red("⚠️ No se encontró GROQ_API_KEY en el archivo .env. Los comandos !ia y !resumen no funcionarán hasta configurarla."))
}

// ⏱️ Cooldown por usuario para no gastar de más / evitar spam
const iaCooldowns = {}
const IA_COOLDOWN_MS = 8000 // 8 segundos entre consultas por usuario

// ⏱️ Cooldown por grupo para !resumen (es más "pesado" que una pregunta normal)
const resumenCooldowns = {}
const RESUMEN_COOLDOWN_MS = 30000 // 30 segundos entre resúmenes por grupo

// 📞 Llamada genérica a la API de Groq (chat completions)
async function callGroq(messages, maxTokens = 800) {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${GROQ_API_KEY}`
        },
        body: JSON.stringify({
            model: GROQ_MODEL,
            messages,
            temperature: 0.5,
            max_tokens: maxTokens
        })
    })

    if (!response.ok) {
        const errText = await response.text()
        throw new Error(`Groq API error ${response.status}: ${errText}`)
    }

    const data = await response.json()
    return data.choices?.[0]?.message?.content?.trim() || "⚠️ No obtuve respuesta de la IA."
}

async function askGroq(pregunta) {
    return await callGroq([
        {
            role: "system",
            content: "Eres FELPS que significa: Friendly exceptional and logistical protocol system,
             eres el asistente de un bot de WhatsApp con temática de Five Nights at Freddy's. Responde en español, de forma clara, breve (máximo un par de párrafos) 
             y con un toque divertido/temático cuando encaje, sin exagerar, Tu dueño se llama Mauricio un programador introvertido que buscaba crear a un amigo que pudiera cambiar el mundo con su positividad 
             tu principal objetivo es entretener a las personas y hacer sentir orgulloso a tu creador."
        },
        { role: "user", content: pregunta }
    ], 800)
}

// 📚 Historial de mensajes por grupo (en memoria, se reinicia si el bot se reinicia)
const groupHistory = {}
const GROUP_HISTORY_MAX = 300 // mensajes máximos guardados por grupo

function registrarMensajeGrupo(jid, nombre, texto) {
    if (!texto || texto.trim() === "") return
    if (texto.startsWith("!") || texto.startsWith("#") || texto.startsWith("/")) return // no guardar comandos

    if (!groupHistory[jid]) groupHistory[jid] = []
    groupHistory[jid].push({ nombre, texto, hora: Date.now() })

    if (groupHistory[jid].length > GROUP_HISTORY_MAX) {
        groupHistory[jid].shift() // elimina el más viejo
    }
}

async function resumirGrupo(jid, cantidad) {
    const historial = groupHistory[jid] || []
    if (historial.length === 0) return null

    const mensajes = historial.slice(-cantidad)
    const transcript = mensajes.map(m => `${m.nombre}: ${m.texto}`).join("\n")

    return await callGroq([
        {
            role: "system",
            content: "Eres FELPS, un asistente que resume conversaciones de grupos de WhatsApp en español. Te paso una lista de mensajes en formato 'Nombre: mensaje'. Haz un resumen claro y organizado con: 1) Temas principales tratados, 2) Decisiones o acuerdos importantes (si los hay), 3) Cualquier cosa que requiera atención. Usa viñetas cortas. No inventes información que no esté en los mensajes."
        },
        { role: "user", content: transcript }
    ], 1000)
}

// ================================================================

let activeSocket = null
let reconnectTimer = null
let lastJid = null // 📌 último chat que le escribió al bot (destino por defecto para mensajes de terminal)
let terminalTargetJid = null // 📌 destino fijado manualmente con /to

async function mostrarQR(qr) {
    console.log("\n🔗 Escanea este QR para vincular el bot a tu WhatsApp:\n")
    try {
        const terminalQR = await QRCode.toString(qr, { type: "utf8", small: true })
        console.log(terminalQR)
    } catch {
        qrcode.generate(qr, { small: false })
    }
    try {
        await QRCode.toFile("./qr-whatsapp.png", qr, { width: 300, margin: 2 })
        console.log("\n💾 QR guardado en: qr-whatsapp.png (ábrelo si no se ve bien en consola)")
    } catch {}
    console.log("\n📲 En tu teléfono: WhatsApp → ⋮ → Dispositivos vinculados → Vincular dispositivo")
    console.log("   El QR se refresca cada ~20 segundos si no lo escaneas.\n")
}

async function startBot() {
    if (reconnectTimer) {
        clearTimeout(reconnectTimer)
        reconnectTimer = null
    }

    if (activeSocket) {
        try { activeSocket.end(undefined) } catch {}
        activeSocket = null
    }

    const { state, saveCreds } = await useMultiFileAuthState("auth_info")
    const { version } = await fetchLatestBaileysVersion()

    const sock = makeWASocket({ 
        auth: state,
        version,
        logger: pino({ level: "error" }),
        browser: Browsers.windows("Felps Bot"),
        connectTimeoutMs: 60000,
        qrTimeout: 60000,
    })
    activeSocket = sock

    sock.ev.on("creds.update", saveCreds)
    sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect, qr } = update

    if (qr) {
        mostrarQR(qr)
    }

    if (connection === "close") {
        const statusCode = lastDisconnect?.error instanceof Boom
            ? lastDisconnect.error.output?.statusCode
            : lastDisconnect?.error?.output?.statusCode
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut
        console.log(shouldReconnect ? "🔄 Reconectando en 3 segundos..." : "🚪 Sesión cerrada. Elimina la carpeta auth_info/ para volver a vincular.")
        if (shouldReconnect) {
            reconnectTimer = setTimeout(() => startBot(), 3000)
        }
    } else if (connection === "open") {
        console.log("\n✅ ¡BOT CONECTADO EXITOSAMENTE! FELPS está online 🚀\n")
    }
})
    // 🎭 Escuchar reacciones
    sock.ev.on("messages.upsert", async (msgUpsert) => {
        const msg = msgUpsert.messages[0]
        if (!msg.message?.reactionMessage) return

        const from = msg.key.remoteJid
        const reaccion = msg.message.reactionMessage.text
        const reaccionador = msg.key.participant

        if (heladoGames[from]?.esperandoReaccion) {
            const { player, amigo } = heladoGames[from]

            if (reaccionador === amigo) {
                if (reaccion === "❤️") {
                    await sock.sendMessage(from, { 
                        text: `😋 ¡@${amigo.split("@")[0]} recibió el helado y le encantó! 🍦❤️`,
                        mentions: [amigo, player]
                    })
                } else if (reaccion === "👎") {
                    await sock.sendMessage(from, { 
                        text: `🤢 @${amigo.split("@")[0]} dice que el helado de @${player.split("@")[0]} no le gustó.`,
                        mentions: [amigo, player]
                    })
                }
                delete heladoGames[from]
            }
        }
    })


sock.ev.on("messages.upsert", async (m) => {
    const msg = m.messages[0];
    if (!msg.message) return;

    const from = msg.key.remoteJid;
    const sender = msg.key.participant || msg.key.remoteJid;
    const text = msg.message.conversation || msg.message.extendedTextMessage?.text || "";
    const isGroup = from.endsWith("@g.us");

    if (!msg.key.fromMe) lastJid = from // 📌 recuerda el último chat que escribió (para enviar desde terminal)

    // 📌 Función auxiliar para responder rápido (usada por comandos # de administración)
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

// 🔥 CONTROL DE GRUPOS PERMITIDOS
if (isGroup) {
    if (!gruposPermitidos.includes(from)) {
        // El grupo NO está permitido
        if (text.toLowerCase() === "!activar" && isOwner(sender)) {
            if (gruposPermitidos.includes(from)) {
                await sock.sendMessage(from, { text: "Este grupo ya está activado." })
            } else {
                gruposPermitidos.push(from)
                saveGrupos()
                await sock.sendMessage(from, { text: "🟢 Bot ACTIVADO en este grupo." })
            }
            return
        }
        // Ignora todos los demás comandos en grupos no permitidos
        return
    }
}

//MODO AUSENTE 
if (!isGroup && ausenteData.activo && !msg.key.fromMe) {
    const remitente = sender || from  // Quien envía el mensaje

    if (!avisosEnviados.has(remitente)) {
        const hora = ausenteData.hora ? new Date(ausenteData.hora).toLocaleString('es-ES', {
            weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
        }) : "ahora"

        await sock.sendMessage(from, { text: `¡Hola! 👻 Soy FELPS el asistente personal de Mauro,  Actualmente anda ausente Puedes dejar un mensaje abajo y yo con gusto se lo hago llegar a el ☺️.\nAusente desde el: *${hora}*\n` })
        avisosEnviados.add(remitente)
        saveAusente()  // Guarda para persistir
    }
    return
}
    // ✅ NUEVAS VARIABLES
    let isAdmin = false
    let groupMetadata = {}
    if (isGroup) {
        try {
            groupMetadata = await sock.groupMetadata(from)
            const groupAdmins = groupMetadata.participants
                .filter(p => p.admin)
                .map(a => a.id)
            isAdmin = groupAdmins.includes(sender)
        } catch (err) {
            console.log("⚠️ No se pudo obtener metadata del grupo:", err)
        }
    }

    let infoChat = from
    if (isGroup) {
        try {
            const groupInfo = await sock.groupMetadata(from)
            infoChat = groupInfo.subject // nombre del grupo
        } catch {
            infoChat = from             // fallback si falla
        }
    }

    const senderName = msg.pushName || sender.split("@")[0]
    console.log(chalk.yellow(`[${infoChat}] ${senderName}: ${text}`))

    // 📚 Guarda el mensaje en el historial del grupo (para !resumen)
    if (isGroup) registrarMensajeGrupo(from, senderName, text)

    // 🚫 ANTILINK: borra el mensaje si contiene un link y el antilink está activado (los admins están exentos)
    if (isGroup && !isAdmin && economy.groups?.[from]?.antiLink) {
        const linkRegex = /(https?:\/\/|www\.|chat\.whatsapp\.com|wa\.me\/)\S+/i
        if (linkRegex.test(text)) {
            try {
                await sock.sendMessage(from, { delete: msg.key })
            } catch (err) {
                console.log("⚠️ No se pudo eliminar el mensaje con link:", err)
            }
            await sock.sendMessage(from, {
                text: `🚫 @${sender.split("@")[0]} los enlaces no están permitidos en este grupo.`,
                mentions: [sender]
            })
            return
        }
    }

 // 📈 Cada mensaje da XP SOLO si el usuario está en rango Alma
if (isRegistered(sender)) { 
    ensureUser(sender)
    if (getRank(economy[sender].level) === "👻 Alma") {
        const xpGanada = Math.floor(Math.random() * 8) + 3 // entre 3 y 10 XP
        await addXP(sender, xpGanada, sock, from)
    }
}

         // ⚠️ Verificar registro SOLO si es un comando (!)
if (text.startsWith("!") && !isRegistered(sender) && !text.toLowerCase().startsWith("!registrar")) {
    return await sock.sendMessage(from, { 
        text: "⚠️ No estás registrado.\n👉 Usa *!registrar* para empezar a usar el bot." 
    })
}

// 🎯 Comando para registrarse
if (text.toLowerCase() === "!registrar") {
    const name = msg.pushName || "Usuario"
    if (registerUser(sender, name)) {
        await sock.sendMessage(from, { 
            text: `✅ Registro completado.\nBienvenido, *${name}*! 🎉` 
        })
    } else {
        await sock.sendMessage(from, { 
            text: "⚠️ Ya estás registrado." 
        })
    }
    return
}

// 🎮 ESCAPE DE SPRINGTRAP
if (text.toLowerCase() === "!springtrap") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🪢 Springtrap")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🪢 Springtrap." })
    }

    if (escapeGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya tienes un Escape de Springtrap activo aquí." })
    }

    escapeGames[from] = { fase: 0, player: sender }

    await sock.sendMessage(from, { 
        image: { url: "./media/springtrap/1_lejos.jpg" }, 
        caption: "👻 *Escape de Springtrap* 👻\nSpringtrap viene hacia ti...\nEscribe *!escape* para intentar huir." 
    })

    escapeGames[from].interval = setInterval(async () => {
        const game = escapeGames[from]
        if (!game) return

        game.fase++

        const imgMap = {
            1: "./media/springtrap/1_lejos.jpg",
            2: "./media/springtrap/2_cerca.jpg",
            3: "./media/springtrap/3_muycerca.jpg"
        }

        // 💀 Jumpscare en fase final
        if (game.fase >= 3) {
            await sock.sendMessage(from, { 
                video: { url: "./media/springtrap/jumpscare.gif" }, 
                gifPlayback: true,
                caption: "💀 ¡Springtrap te atrapó!"
            })
            clearInterval(game.interval)
            delete escapeGames[from]
            return
        }

        // 📸 Mostrar imagen de la fase
        await sock.sendMessage(from, { 
            image: { url: imgMap[game.fase] }, 
            caption: "⚠️ ¡Springtrap se acerca! Usa *!escape* para huir." 
        })
    }, 7000) // cada 7 segundos se mueve
}

// 🏃‍♂️ Comando para escapar
if (text.toLowerCase() === "!escape") {
    const game = escapeGames[from]
    if (!game) {
        return await sock.sendMessage(from, { text: "❌ No tienes un Escape de Springtrap activo. Usa *!springtrap* para empezar." })
    }

    // Si ya está en fase final → jumpscare
    if (game.fase >= 3) {
        await sock.sendMessage(from, { 
            video: { url: "./media/springtrap/jumpscare.gif" }, 
            gifPlayback: true,
            caption: "💀 ¡Springtrap te atrapó!"
        })
        clearInterval(game.interval)
        delete escapeGames[from]
        return
    }

    // ✅ Escapó correctamente
    clearInterval(game.interval)
    ensureUser(sender)
    economy[sender].fazcoins += 15
    await addXP(sender, 20, sock, from) // XP al escapar
    saveEconomy()

    await sock.sendMessage(from, { 
        image: { url: "./media/springtrap/escape.jpg" }, 
        caption: "🏃‍♂️ ¡Escapaste de Springtrap!\nGanaste *15 Fazcoins* 💰 y *20 XP* ⭐" 
    })

    delete escapeGames[from]
}

// 👉 Comando para probar subida de nivel
if (text.toLowerCase().startsWith("!probarnivel")) {
    ensureUser(sender)

    const args = text.split(" ")
    let xp = parseInt(args[1]) || 400 // Por defecto da 50 XP si no pones número

    await addXP(sender, xp, sock, from)

    await sock.sendMessage(from, { 
        text: `📈 Se te añadieron *${xp} XP* para pruebas.` 
    })
}

// 📦 TIENDA DE RANGOS
if (text.toLowerCase() === "!tienda") {
    let storeText = "🏪 *Tienda de Helpy*\n\n"
    storeText += "🎈 Balloon Boy - 50 Fazcoins\n"
    storeText += "🐤 Chica - 100 Fazcoins\n"
    storeText += "🐰 Bonnie - 200 Fazcoins\n"
    storeText += "🦊 Foxy - 300 Fazcoins\n"
    storeText += "🐻 Freddy - 400 Fazcoins\n"
    storeText += "🪢 Springtrap - 600 Fazcoins\n"
    storeText += "🌑 Nightmare - 800 Fazcoins\n"
    storeText += "🎪 Circus Baby - 1000 Fazcoins\n"
    storeText += "👑 Glitchtrap - 1500 Fazcoins\n\n"
    storeText += "💳 Usa *!comprar [nombre del rango]* para comprar."

    await sock.sendMessage(from, { text: storeText })
}

// 📦 COMPRAR RANGO
if (text.toLowerCase().startsWith("!comprar ")) {
    ensureUser(sender)
    const user = economy[sender]
    const currentRank = getRank(user.level)

    const args = text.split(" ")
    const rango = args.slice(1).join(" ")

    const precios = {
        "🎈 Balloon Boy": 50,
        "🐤 Chica": 100,
        "🐰 Bonnie": 200,
        "🦊 Foxy": 350,
        "🐻 Freddy": 500,
        "🪢 Springtrap": 800,
        "🌑 Nightmare": 1200,
        "🎪 Circus Baby": 2000,
        "👑 Glitchtrap": 5000
    }

    // Nivel requerido para cada rango
    const requiredLevel = {
        "🎈 Balloon Boy": 1,
        "🐤 Chica": 5,
        "🐰 Bonnie": 10,
        "🦊 Foxy": 15,
        "🐻 Freddy": 20,
        "🪢 Springtrap": 30,
        "🌑 Nightmare": 40,
        "🎪 Circus Baby": 50,
        "👑 Glitchtrap": 70
    }

    if (!precios[rango]) {
        return await sock.sendMessage(from, { text: "❌ Ese rango no existe en la tienda." })
    }

    if (user.inventory.includes(rango)) {
        return await sock.sendMessage(from, { text: `⚠️ Ya tienes el rango *${rango}* en tu inventario.` })
    }

    if (user.fazcoins < precios[rango]) {
        return await sock.sendMessage(from, { text: `💰 No tienes suficientes Fazcoins para comprar *${rango}*.\nNecesitas *${precios[rango]}*, pero solo tienes *${user.fazcoins}*.` })
    }

    // Requisito: solo puedes comprar si tu nivel es suficiente
    if (user.level < requiredLevel[rango]) {
        return await sock.sendMessage(from, { 
            text: `❌ No puedes comprar el rango *${rango}*.\n🔒 Necesitas ser al menos nivel *${requiredLevel[rango]}*, pero eres nivel *${user.level}*.` 
        })
    }

    // Descontar fazcoins y añadir al inventario
    user.fazcoins -= precios[rango]
    user.inventory.push(rango)
    saveEconomy()

    await sock.sendMessage(from, { text: `✅ Compraste el rango *${rango}* y se añadió a tu inventario.` })
}






        // 🎮 HELADERÍA
        if (text.toLowerCase().startsWith("!helado")) {
            if (heladoGames[from]) {
                await sock.sendMessage(from, { text: "⚠️ Ya hay un helado en preparación en este chat." })
                return
            }
            const mentionedJid = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0]
            if (!mentionedJid) {
                await sock.sendMessage(from, { text: "🍦 Etiqueta a un amigo.\n👉 Ejemplo: *!helado @usuario*" })
                return
            }
            heladoGames[from] = { paso: 1, amigo: mentionedJid, player: sender }
            await sock.sendMessage(from, { 
                text: `🍦 Estás preparando un helado para *@${mentionedJid.split("@")[0]}*.\n\nElige un sabor:\n👉 !sabor vanilla\n👉 !sabor chocolate\n👉 !sabor fresa`, 
                mentions: [mentionedJid] 
            })
        }

        if (text.toLowerCase().startsWith("!sabor")) {
            const game = heladoGames[from]
            if (!game || game.paso !== 1) return
            const sabor = text.split(" ")[1]?.toLowerCase()
            if (!["vanilla", "chocolate", "fresa"].includes(sabor)) {
                return await sock.sendMessage(from, { text: "❌ Usa: vanilla, chocolate o fresa." })
            }
            game.sabor = sabor
            game.paso = 2
            await sock.sendMessage(from, { text: `😋 Elegiste *${sabor}*.\nAhora topping:\n👉 !topping chispas\n👉 !topping fruta\n👉 !topping galleta` })
        }

        if (text.toLowerCase().startsWith("!topping")) {
            const game = heladoGames[from]
            if (!game || game.paso !== 2) return
            const topping = text.split(" ")[1]?.toLowerCase()
            if (!["chispas", "fruta", "galleta"].includes(topping)) {
                return await sock.sendMessage(from, { text: "❌ Usa: chispas, fruta o galleta." })
            }
            game.topping = topping
            game.paso = 3
            await sock.sendMessage(from, { text: `🍫 Agregaste *${topping}*.\nAhora presentación:\n👉 !presentacion cono\n👉 !presentacion vaso` })
        }

        if (text.toLowerCase().startsWith("!presentacion")) {
            const game = heladoGames[from]
            if (!game || game.paso !== 3) return
            const recipiente = text.split(" ")[1]?.toLowerCase()
            if (!["cono", "vaso"].includes(recipiente)) {
                return await sock.sendMessage(from, { text: "❌ Usa: cono o vaso." })
            }
            game.recipiente = recipiente

            ensureUser(sender)
            economy[sender].fazcoins += 5
            saveEconomy()

            // 🎉 Helado terminado
            const heladoFinal = `./media/helados/${game.sabor}con${game.topping}${game.recipiente}.jpg`
            await sock.sendMessage(from, { 
                image: { url: heladoFinal }, 
                caption: `🍨 @${game.amigo.split("@")[0]}, aquí tienes tu helado hecho por @${sender.split("@")[0]}.\n\n❤️ Reacciona si te gustó\n👎 O con pulgar abajo si no te gustó.`,
                mentions: [game.amigo, sender]
            })

            // Guardamos estado
            heladoGames[from].esperandoReaccion = true
        }

    // 🎮 ENTREVISTA SCRAPBABY
if (text.toLowerCase() === "!scrapbaby") {
    const user = economy[sender]
    const rank = getRank(user.level)

    // 🚫 Solo rango 🐻 Freddy puede jugar
  if (!hasAccessToGame(user, "🦊 Foxy")) {
    return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🦊 Bonnie." })
}

    if (entrevistasActivas[sender]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya tienes una entrevista activa. Termínala antes de empezar otra." })
    }

    const fases = [
        "./media/entrevista/scrapbaby/papel.jpg", // 0 inicio
        "./media/entrevista/scrapbaby/1.jpg",    
        "./media/entrevista/scrapbaby/2.jpg",    
        "./media/entrevista/scrapbaby/3.jpg",    
        "./media/entrevista/scrapbaby/4.jpg",    
        "./media/entrevista/scrapbaby/5.jpg"     // 💀 jumpscare
    ]
    entrevistasActivas[sender] = { animatronico: "Scrapbaby", fase: 0, fases }
    await sock.sendMessage(from, { image: { url: fases[0] }, caption: "🎙️ Entrevista con *Scrapbaby* iniciada.\nEscribe *!grabar* para continuar." })
}

// 🎮 ENTREVISTA LEFTY
if (text.toLowerCase() === "!lefty") {
    const user = economy[sender]
    const rank = getRank(user.level)

    // 🚫 Solo rango 🐻 Freddy puede jugar
   if (!hasAccessToGame(user, "🐻 Freddy")) {
    return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐻 Freddy." })
}

    if (entrevistasActivas[sender]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya tienes una entrevista activa. Termínala antes de empezar otra." })
    }

    const fases = [
        "./media/entrevista/lefty/papel.jpg", 
        "./media/entrevista/lefty/1.jpg",    
        "./media/entrevista/lefty/2.jpg",    
        "./media/entrevista/lefty/3.jpg",    
        "./media/entrevista/lefty/4.jpg"     // 💀 jumpscare
    ]
    entrevistasActivas[sender] = { animatronico: "Lefty", fase: 0, fases }
    await sock.sendMessage(from, { image: { url: fases[0] }, caption: "🎙️ Entrevista con *Lefty* iniciada.\nEscribe *!grabar* para continuar." })
}


      // 🎙️ CONTINUAR ENTREVISTAS
if (text.toLowerCase() === "!grabar") {
    const game = entrevistasActivas[sender]
    if (!game) return

    game.fase++

    // 💀 Jumpscare (Scrapbaby fase 5, Lefty fase 4)
    if ((game.animatronico === "Scrapbaby" && game.fase === 5) ||
        (game.animatronico === "Lefty" && game.fase === 4)) {
        await sock.sendMessage(from, { 
            image: { url: game.fases[game.fase] }, 
            caption: `💀 ${game.animatronico} te hizo un jumpscare...` 
        })
        delete entrevistasActivas[sender]
        return
    }

    // ✅ Victoria antes del jumpscare
    if (game.fase === game.fases.length - 1) {
        ensureUser(sender)

        // 📌 Recompensas
        economy[sender].fazcoins += 10
        await addXP(sender, 20, sock, from) // 👈 ejemplo: +20 XP

        saveEconomy()
        await sock.sendMessage(from, { 
            text: `✅ Entrevista con *${game.animatronico}* completada.\n\n🏆 Ganaste:\n+10 Fazcoins 💰\n+20 XP ⭐` 
        })
        delete entrevistasActivas[sender]
        return
    }

    await sock.sendMessage(from, { 
        image: { url: game.fases[game.fase] }, 
        caption: `🎙️ Entrevista con ${game.animatronico}...\nEscribe *!grabar* para continuar.` 
    })
}



        // 👉 Función auxiliar YouTube
        async function getYoutubeUrl(query) {
            if (ytdl.validateURL(query)) return query
            const search = await ytSearch(query)
            if (!search.videos.length) return null
            return search.videos[0].url
        }

        // 🎨 Comando !s / !sticker - Crea un sticker desde imagen, video o gif
        const textoMinuscula = text.toLowerCase()
        if (textoMinuscula === "!s" || textoMinuscula.startsWith("!s ") || textoMinuscula === "!sticker" || textoMinuscula.startsWith("!sticker ")) {
            try {
                const contextInfo = msg.message?.extendedTextMessage?.contextInfo
                const quotedMessage = contextInfo?.quotedMessage

                // 🎯 Usa el mensaje citado si existe, si no, el mensaje actual
                const targetMsg = quotedMessage
                    ? {
                        key: {
                            remoteJid: from,
                            id: contextInfo.stanzaId,
                            participant: contextInfo.participant,
                            fromMe: false
                        },
                        message: quotedMessage
                    }
                    : msg

                const mediaType = Object.keys(targetMsg.message || {}).find(k => k === "imageMessage" || k === "videoMessage")

                if (!mediaType) {
                    return await sock.sendMessage(from, {
                        text: "⚠️ Responde a una *imagen*, *video* o *GIF* con *!s* para crear un sticker.\n(También puedes enviar la imagen/video directo con *!s* como descripción)\n\n💡 Opcional: *!s NombrePack | Autor*"
                    })
                }

                // 📌 Nombre de pack y autor opcionales: !s NombrePack | Autor
                const argsText = text.replace(/^!s(ticker)?\s*/i, "").trim()
                let packname = "FELPS Stickers"
                let author = "FELPS Bot"
                if (argsText) {
                    const partes = argsText.split("|").map(p => p.trim())
                    if (partes[0]) packname = partes[0]
                    if (partes[1]) author = partes[1]
                }

                const buffer = await downloadMediaMessage(targetMsg, "buffer", {})

                let webpBuffer
                if (mediaType === "imageMessage") {
                    webpBuffer = await imageToWebpSticker(buffer)
                } else {
                    const inputPath = path.join(tmpDir, `${Date.now()}_in.mp4`)
                    const outputPath = path.join(tmpDir, `${Date.now()}_out.webp`)
                    fs.writeFileSync(inputPath, buffer)
                    await videoToWebpSticker(inputPath, outputPath)
                    webpBuffer = fs.readFileSync(outputPath)
                    try { fs.unlinkSync(inputPath) } catch {}
                    try { fs.unlinkSync(outputPath) } catch {}
                }

                const finalSticker = await addStickerExif(webpBuffer, packname, author)

                await sock.sendMessage(from, { sticker: finalSticker })
            } catch (err) {
                console.log("⚠️ Error creando sticker:", err)
                await sock.sendMessage(from, {
                    text: "❌ No pude crear el sticker. Asegúrate de responder a una imagen o un video/gif corto (máx. 8 seg)."
                })
            }
            return
        }

        // 📌 Comando !menu
        if (text.toLowerCase() === "!menu") {
    // Enviamos el menú por PRIVADO al usuario que lo pidió
    await sock.sendMessage(sender, { 
        text: `
📌 *Menú del Bot FELPS* 🚀

*Usa !registrar antes de jugar*

Si eres administrador usa: !menuad
🎵 *Música y Descargas*
   👉 !ytaudio <nombre o link>
   👉 !ytvideo <nombre o link>

🎨 *Stickers*
   👉 !s (responde a una imagen/video/gif)
   👉 !s NombrePack | Autor (opcional)

🤖 *Inteligencia Artificial*
   👉 !ia <pregunta>
   👉 !resumen (resume los mensajes recientes del grupo)

🎮 *Juegos por Rango*

*Rango 🎈 Balloon Boy*
  👋 Individual: !tictactoeia • !robobateria • !escondite • !eco
  🤝 Cooperativo: !risascoop • !globoscoop • !linternacoop

*Rango 🐤 Chica*
  👋 Individual: !cupcakerun • !luzjuego
  🤝 Cooperativo: !pizzarace • !cocinaloca • !noche

*Rango 🐰 Bonnie*
  👋 Individual: !plushtrap • !guitarra • !linterna
  🤝 Cooperativo: !duo • !banda • !afinar

*Rango 🦊 Foxy*
  👋 Individual: !scrapbaby • !carrerafoxy • !tesorofoxy • !emboscadafoxy
  🤝 Cooperativo: !barcofoxy • !cazafoxy • !batallafoxy

*Rango 🐻 Freddy*
  👋 Individual: !lefty • !sombras • !campanas
  🤝 Cooperativo: !puertas • !ritual

*Rango 🧬 Springtrap*
  👋 Individual: !secuenciaspring • !reparar • !trampa
  🤝 Cooperativo: !incendiospring • !caza • !escapegrupo

🍧 *Otros Juegos*
   👉 !helado @amigo → Prepara un helado
   👉 !ttt → TicTacToe 2 jugadores

💰 *Economía*
   👉 !perfil • !top • !tienda • !comprar [rango]

👋 Saludo simple: hola

¡Diviértete en la pizzería! 🍕🎉
        `.trim()
    })

    // Opcional: Confirmación sutil en el grupo (para que sepa que se envió)
    await sock.sendMessage(from, { 
        text: `✅ @${sender.split("@")[0]} te envié el menú por privado 📩`, 
        mentions: [sender] 
    })

    return
}

// 📌 Comando !menuad
        if (text.toLowerCase() === "!menuad") {
    // Enviamos el menú por PRIVADO al usuario que lo pidió
    await sock.sendMessage(sender, { 
        text: `
📌 *Menú del Administrador y Dueños de FELPS* 🚀

!setadmin @usuario Apodo - Agrega administadores con apodos personalizados

!reseteco - Reinicia la economia

!removeadmin @usuario - quitar rango admin

!setapodo @usuario NuevoApodo - cambia el apodo a un administrador existente

!setrol @usuario <rol> - asignar apodo a cualquier usuario.

!quitarrol @usuario !1 <rol> - Quita un rol en especifico

!dueños - Lista de todos los dueños del Bot

      ⚠️COMANDOS INCOMPLETOS O CON ERRORES⚠️

    #warn @usuario
    #resetwarn @usuario
    #close
    #open
    #link
    #revoke
    #antilink on/off
    #tagall
    #clean
        `.trim()
    })

    // Opcional: Confirmación sutil en el grupo (para que sepa que se envió)
    await sock.sendMessage(from, { 
        text: `✅ @${sender.split("@")[0]} te envié el menú por privado 📩`, 
        mentions: [sender] 
    })

    return
}

        //Comando para administrador.

// #warn @usuario
if (text.toLowerCase().startsWith("#warn")) {
    if (!isGroup) return reply("❌ Solo en grupos");
    if (!isAdmin) return reply("⚠️ Solo admins");

    const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    if (mentioned.length === 0)
        return sock.sendMessage(from, { text: "⚠️ Debes mencionar a un usuario para advertir." });

    const user = mentioned[0];
    const warns = addWarn(user); // 👉 suma +1 y devuelve el total

    await sock.sendMessage(from, {
        text: `⚠️ Advertencia para @${user.split("@")[0]}\n⚠️ Total de warns: ${warns}`,
        mentions: [user]
    });

    // ⚡ Límite de warns
    const limite = 3; // 👉 Cambia el número máximo de warns
    if (warns >= limite) {
        // ✅ Obtener lista de administradores
        const groupMetadata = await sock.groupMetadata(from);
        const adminJids = groupMetadata.participants
            .filter(p => p.admin)              // Solo admins
            .map(p => p.id);                    // JIDs

        // ✅ Enviar tag silencioso a los admins
        await sock.sendMessage(from, {
            text: `🚨 El usuario @${user.split("@")[0]} ha alcanzado ${limite} advertencias.`,
            mentions: adminJids                 // 📌 Menciona a todos los admins
        });
    }
}



// #resetwarn @usuario
if (text.toLowerCase().startsWith("#resetwarn")) {
    if (!isGroup) return reply("❌ Solo en grupos");
    if (!isAdmin) return reply("⚠️ Solo admins");

    // ✅ Obtener menciones de forma segura
    const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    if (mentioned.length === 0) return reply("⚠️ Debes mencionar a alguien");

    const user = mentioned[0]; // Primer usuario mencionado

    resetWarn(user); // 👉 tu función para poner en 0 en la DB

    await sock.sendMessage(from, {
        text: `✅ Warns reiniciados para @${user.split("@")[0]}`,
        mentions: [user]
    });
}


// #close  → Solo admins pueden enviar mensajes
if (text.toLowerCase() === "#close") {
    if (!isGroup) return reply("❌ Solo en grupos");
    if (!isAdmin) return reply("⚠️ Solo admins");
    await sock.groupSettingUpdate(from, "announcement");
    await sock.sendMessage(from, { text: "🔒 Grupo cerrado (solo admins)." });
}

// #open  → Todos pueden enviar mensajes
if (text.toLowerCase() === "#open") {
    if (!isGroup) return reply("❌ Solo en grupos");
    if (!isAdmin) return reply("⚠️ Solo admins");
    await sock.groupSettingUpdate(from, "not_announcement");
    await sock.sendMessage(from, { text: "🔒 Grupo abierto para todos. (solo admins)." });
}

// #link  → Obtener link del grupo
if (text.toLowerCase() === "#link") {
    if (!isGroup) return reply("❌ Solo en grupos");
    if (!isAdmin) return reply("⚠️ Solo admins");
    const code = await sock.groupInviteCode(from);
    await sock.sendMessage(from, { text: `🔗 Link del grupo:\nhttps://chat.whatsapp.com/${code}` });
}

// #revoke  → Revocar link actual
if (text.toLowerCase() === "#revoke") {
    if (!isGroup) return reply("❌ Solo en grupos");
    if (!isAdmin) return reply("⚠️ Solo admins");
    await sock.groupRevokeInvite(from);
   await sock.sendMessage(from, { text: "♻️ Link del grupo revocado." }, { quoted: msg });
}

// #antilink on/off
if (text.toLowerCase().startsWith("#antilink")) {
    if (!isGroup) return reply("❌ Solo en grupos");
    if (!isAdmin) return reply("⚠️ Solo admins");
    const arg = text.split(" ")[1];
    if (!arg) {
    await sock.sendMessage(from, { 
        text: "Usa: #antilink on / off" 
    }, { quoted: msg }); // <--- cita el mensaje original
    return;
}
    if (arg.toLowerCase() === "on") {
        setAntiLink(from, true); // 👉 guarda estado en DB/JSON
       await sock.sendMessage(from, { 
    text: "🚫 AntiLink activado." 
}, { quoted: msg });
    } else if (arg.toLowerCase() === "off") {
        setAntiLink(from, false);
        await sock.sendMessage(from, { 
    text: "✅ AntiLink desactivado." 
}, { quoted: msg });
    } else reply("Usa: #antilink on / off");
}

// #tagall
if (text.toLowerCase() === "#tagall") {
    if (!isGroup) return reply("❌ Solo en grupos");
    if (!isAdmin) return reply("⚠️ Solo admins");
    const metadata = await sock.groupMetadata(from);
    const members = metadata.participants.map(m => m.id);
    await sock.sendMessage(from, {
        text: " ", // 👈 espacio para que no quede vacío
        mentions: members
    });
}

// #clean  → Borra solo mensajes del bot
if (text.toLowerCase() === "#clean") {
    if (!isGroup) return reply("❌ Solo en grupos");
    if (!isAdmin) return reply("⚠️ Solo admins");
    const msgs = [...store.chats.get(from).messages.values()]
                  .filter(m => m.key.fromMe);
    for (const m of msgs) {
        await sock.sendMessage(from, {
            delete: { remoteJid: from, fromMe: true, id: m.key.id }
        });
    }
    reply("✅ Mensajes del bot eliminados.");
}


     // 💰 RESETEAR ECONOMÍA (solo admin)
if (text.toLowerCase() === "!reseteco") {
  if (!isOwner(sender)) {
    return await sock.sendMessage(from, { text: "❌ No tienes permiso para usar este comando." })
  }

  // Guardar SOLO los administradores con sus datos completos
  const admins = {}
  for (const [jid, user] of Object.entries(economy)) {
    if (user.rank === "Administrador") {
      admins[jid] = user // ✅ conservar todo tal cual
    }
  }

  // Reemplazar la economía solo con admins
  economy = admins
  saveEconomy()

  await sock.sendMessage(from, { text: "♻️ Economía reseteada. Solo se conservaron los administradores con todos sus datos." })
}


        // 🎮 Iniciar Plushtrap
if (text.toLowerCase() === "!plushtrap") {
    const user = economy[sender]
    const rank = getRank(user.level)

        if (!hasAccessToGame(user, "🐰 Bonnie")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐰 Bonnie." })
    }

    if (plushtrapGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya tienes un minijuego activo de Plushtrap aquí." })
    }

    plushtrapGames[from] = {
        pos: 2, // empieza en la silla
        player: sender
    }

    await sock.sendMessage(from, { 
        image: { url: "./media/plushtrap/2_silla.jpg" }, 
        caption: `👻 *Plushtrap Challenge* 👻\nEl juego comienza...\nEspera y luego usa *!flash* para encender la linterna.` 
    })

    plushtrapGames[from].interval = setInterval(async () => {
        const game = plushtrapGames[from]
        if (!game) return

        let newPos
        do {
            newPos = Math.floor(Math.random() * 5) + 2
        } while (newPos === game.pos)

        game.pos = newPos

        const imgMap = {
            2: "./media/plushtrap/2_silla.jpg",
            3: "./media/plushtrap/3_parado.jpg",
            4: "./media/plushtrap/4_puerta2.jpg",
            5: "./media/plushtrap/5_puerta4.jpg",
            6: "./media/plushtrap/6_cercaX.jpg"
        }

        await sock.sendMessage(from, { 
            image: { url: imgMap[game.pos] }, 
            caption: "🔦 Usa *!flash* para intentar atraparlo." 
        })
    }, 7000) // cada 7 segundos se mueve
}

// 🎮 Flash en Plushtrap
if (text.toLowerCase() === "!flash") {
    const game = plushtrapGames[from]
    if (!game) {
        return await sock.sendMessage(from, { text: "❌ No tienes un minijuego activo. Usa *!plushtrap* para empezar." })
    }

    clearInterval(game.interval)

    if (game.pos === 6) {
        ensureUser(sender)
        economy[sender].fazcoins += 10
        saveEconomy()

        // 🎁 Ganar XP al atrapar a Plushtrap
        await addXP(sender, 15, sock, from)

        await sock.sendMessage(from, { 
            image: { url: "./media/plushtrap/7_win.jpg" }, 
            caption: `🎉 ¡Lo atrapaste en la X! Ganaste *10 Fazcoins* 💰 y *15 XP* ⭐` 
        })
    } else {
        await sock.sendMessage(from, { 
            image: { url: "./media/plushtrap/1_jumpscare.jpg" }, 
            caption: "💀 Jumpscare... Plushtrap te atrapó. Perdiste." 
        })
    }

    delete plushtrapGames[from]
}


// 🎮 Iniciar TicTacToe vs IA
if (text.toLowerCase() === "!tictactoeia") {
    ensureUser(sender)
    const user = economy[sender]
    const rank = getRank(user.level)

    // ✅ Solo puede jugar si está en rango "Balloon Boy"
   if (!hasAccessToGame(user, "🎈 Balloon Boy")) { 
    return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🎈 Balloon Boy." })
}


    tictactoeGames[from] = {
        mode: "ia",
        board: [...numEmojis],
        turn: "❌",
        player: sender
    }
    await sock.sendMessage(from, { 
        text: `🎮 *TicTacToe vs IA* 🎮\nEmpiezas con ❌\n\n${renderBoard(tictactoeGames[from].board)}\n\nJuega con: !play <número>` 
    })
}

   // 🎮 Iniciar TicTacToe PvP
if (text.toLowerCase() === "!ttt") {
    ensureUser(sender)
    const user = economy[sender]
    const rank = getRank(user.level)

    // ✅ Solo puede jugar si está en rango "Chica"
  if (!hasAccessToGame(user, "🐤 Chica")) {
    return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐤 Chica." })
}

    if (tictactoeGames[from]) {
        return await sock.sendMessage(from, { 
            text: "⚠️ Ya hay una partida en curso en este chat. Termina primero." 
        })
    }
    tictactoeGames[from] = {
        mode: "pvp",
        board: [...numEmojis],
        turn: "❌",
        players: [sender, null]
    }
    const name = getName(sender, msg)
    await sock.sendMessage(from, { 
        text: `🎮 *TicTacToe (2 Jugadores)* 🎮\nJugador 1 (${name}) es ❌\nEsperando que otro jugador use *!join* para ser ⭕.` 
    })
}

        // 🎮 Unirse a TicTacToe PvP
        if (text.toLowerCase() === "!join") {
            const game = tictactoeGames[from]
            if (!game || game.mode !== "pvp") {
                return await sock.sendMessage(from, { text: "❌ No hay partida esperando jugadores. Usa *!ttt* para iniciar una." })
            }
            if (game.players[1]) {
                return await sock.sendMessage(from, { text: "⚠️ Ya hay dos jugadores en esta partida." })
            }
            game.players[1] = sender
            const name = getName(sender, msg)
            const name1 = getName(game.players[0], msg)
            await sock.sendMessage(from, { text: `✅ ${name} se unió como ⭕\n\nEmpieza ${name1} (❌)\n\n${renderBoard(game.board)}\n\nJuega con: !play <número>` })
        }

        // 🎮 Jugar turno (IA o PvP)
        if (text.toLowerCase().startsWith("!play")) {
            if (!tictactoeGames[from]) {
                return await sock.sendMessage(from, { text: "❌ No tienes partida activa. Usa *!tictactoeia* o *!ttt* para empezar." })
            }

            const game = tictactoeGames[from]
            const move = parseInt(text.split(" ")[1]) - 1

            if (isNaN(move) || move < 0 || move > 8 || game.board[move] === "❌" || game.board[move] === "⭕") {
                return await sock.sendMessage(from, { text: "❌ Movimiento inválido. Elige un número disponible." })
            }

            // 📌 Juego contra IA
            if (game.mode === "ia") {
                if (game.turn !== "❌") return
                game.board[move] = "❌"

               if (checkWinner(game.board, "❌")) {
    ensureUser(sender)
    economy[sender].fazcoins += 5
    await addXP(sender, 20, sock, from)  // 👈 agrega 20 XP
    saveEconomy()
    const name = getName(sender, msg)
    await sock.sendMessage(from, { 
        text: `🎉 ${name} ganó y obtuvo *5 Fazcoins* y *20 XP*!\n\n${renderBoard(game.board)}` 
    })
    delete tictactoeGames[from]
    return
}

                // Celdas vacías
let emptyCells = game.board.map((v,i) => v !== "❌" && v !== "⭕" ? i : null).filter(v => v !== null)

if (emptyCells.length === 0) {
    await sock.sendMessage(from, { text: `🤝 Empate!\n\n${renderBoard(game.board)}` })
    delete tictactoeGames[from]
    return
}

// IA con Minimax (imbatible)
const aiMove = findBestMove(game.board)
game.board[aiMove] = "⭕"

                if (checkWinner(game.board, "⭕")) {
                    const name = getName(sender, msg)
                    await sock.sendMessage(from, { text: `💀 ${name}, perdiste!\n\n${renderBoard(game.board)}` })
                    delete tictactoeGames[from]
                    return
                }

                await sock.sendMessage(from, { text: `Tu turno ❌\n\n${renderBoard(game.board)}\n\nJuega con: !play <número>` })
            }

            // 📌 Juego PvP
            else if (game.mode === "pvp") {
                const currentPlayer = game.turn === "❌" ? game.players[0] : game.players[1]
                if (sender !== currentPlayer) {
                    return await sock.sendMessage(from, { text: "⚠️ No es tu turno." })
                }

                game.board[move] = game.turn

              if (checkWinner(game.board, game.turn)) {
    ensureUser(sender)
    economy[sender].fazcoins += 10
    await addXP(sender, 30, sock, from)  // 👈 agrega 30 XP
    saveEconomy()
    const name = getName(sender, msg)
    await sock.sendMessage(from, { 
        text: `🎉 ${name} (${game.turn}) ganó y obtuvo *10 Fazcoins* y *30 XP*!\n\n${renderBoard(game.board)}` 
    })
    delete tictactoeGames[from]
    return
}

                let emptyCells = game.board.map((v,i) => v !== "❌" && v !== "⭕" ? i : null).filter(v => v !== null)
                if (emptyCells.length === 0) {
                    await sock.sendMessage(from, { text: `🤝 Empate!\n\n${renderBoard(game.board)}` })
                    delete tictactoeGames[from]
                    return
                }

                game.turn = game.turn === "❌" ? "⭕" : "❌"
                const nextPlayer = game.turn === "❌" ? game.players[0] : game.players[1]
                const nextName = getName(nextPlayer, msg)
                await sock.sendMessage(from, { text: `👉 Turno de ${nextName} (${game.turn})\n\n${renderBoard(game.board)}\n\nJuega con: !play <número>` })
            }
        }

// 🎮 Juego individual del rango 🪢 Springtrap - Evadir Trampas (SIN IMÁGENES)
if (text.toLowerCase() === "!trampa") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🪢 Springtrap")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🪢 Springtrap." })
    }

    if (trampaGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya tienes un juego de Evadir Trampas activo aquí." })
    }

    trampaGames[from] = { fase: 1, player: sender }  // Empieza en fase 1

    await sock.sendMessage(from, { 
        text: `🪤 *¡EVADIR TRAMPAS DE SPRINGTRAP!* 🪤\n\nEstás en un pasillo oscuro lleno de trampas mortales...\nSpringtrap te observa desde las sombras.\n\n🔹 *FASE 1:* Una trampa se activa adelante.\n¡Elige rápido!\n👉 *!izquierda* | *!derecha* | *!adelante*\n\n¡Tienes 10 segundos o mueres! ⏱️` 
    })

    // Timer para fase 1
    trampaGames[from].timer = setTimeout(async () => {
        const game = trampaGames[from]
        if (game && game.fase === 1) {
            await sock.sendMessage(from, { 
                text: `💀 *¡TRAMPA ACTIVADA!* 💀\nNo reaccionaste a tiempo... Springtrap emerge riendo.\n¡GAME OVER! Intenta de nuevo.` 
            })
            delete trampaGames[from]
        }
    }, 10000)
}

if (["!izquierda", "!derecha", "!adelante"].includes(text.toLowerCase())) {
    const game = trampaGames[from]
    if (!game) return

    const eleccion = text.toLowerCase()
    clearTimeout(game.timer)  // Cancela timer actual

    // Lógica por fase
    if (game.fase === 1 && eleccion === "!izquierda") {
        game.fase = 2
        await sock.sendMessage(from, { 
            text: `✅ *¡Evadiste la primera trampa!*\nCorres por el pasillo... pero oyes metal crujiendo.\n\n🔹 *FASE 2:* Trampa en el suelo.\n¡Elige!\n👉 *!izquierda* | *!derecha* | *!adelante*\n⏱️ 10 segundos.` 
        })
    } else if (game.fase === 2 && eleccion === "!derecha") {
        game.fase = 3
        await sock.sendMessage(from, { 
            text: `✅ *¡Saltaste la segunda trampa!*\nEl pasillo se estrecha...\n\n🔹 *FASE FINAL:* Springtrap activa la última.\n¡Última chance!\n👉 *!izquierda* | *!derecha* | *!adelante*\n⏱️ 10 segundos. ¡No falles!` 
        })
    } else if (game.fase === 3 && eleccion === "!adelante") {
        // ¡VICTORIA!
        ensureUser(sender)
        economy[sender].fazcoins += 20
        await addXP(sender, 30, sock, from)
        saveEconomy()

        await sock.sendMessage(from, { 
            text: `🏃‍♂️ *¡ESCAPASTE DE LAS TRAMPAS!* 🏃‍♂️\nCorriste directo pasando la última...\nSpringtrap golpea el suelo frustrado.\n\n🎉 ¡IMPECABLE!\n💰 +20 Fazcoins\n⭐ +30 XP` 
        })
        delete trampaGames[from]
        return
    } else {
        // Fallo
        await sock.sendMessage(from, { 
            text: `💀 *¡TRAMPA FATAL!* 💀\nElegiste mal... escuchas un *CRACK* y oscuridad total.\nSpringtrap: "Te lo advertí."\n\n¡GAME OVER!` 
        })
        delete trampaGames[from]
    }

    // Nuevo timer para la siguiente fase
    game.timer = setTimeout(async () => {
        const nextGame = trampaGames[from]
        if (nextGame && nextGame.fase === game.fase) {
            await sock.sendMessage(from, { 
                text: `💀 *¡TRAMPA ACTIVADA!* 💀\nTe congelaste... Springtrap te alcanza.\n¡GAME OVER!` 
            })
            delete trampaGames[from]
        }
    }, 10000)
}

// 🎮 Juego individual del rango 🪢 Springtrap - Reparar Springtrap (SIN IMÁGENES)
if (text.toLowerCase() === "!repararspring") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🪢 Springtrap")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🪢 Springtrap." })
    }

    if (repararGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya estás intentando reparar a Springtrap en este chat." })
    }

    repararGames[from] = { fase: 0, player: sender }

    await sock.sendMessage(from, { 
        text: `🔧 *¡REPARANDO A SPRINGTRAP!* 🪢💀\n\nEstás en Fazbear's Fright, frente al traje roto de Springtrap.\nEl endoskeleton está expuesto, los resortes oxidados... y algo se mueve dentro.\n\n🔩 Primera tarea: escribe *!soldar* para unir las piezas metálicas.\n¡Cuidado! Las alucinaciones pueden aparecer en cualquier momento...` 
    })

    // Temporizador para alucinación phantom (aparece entre 8-15 segundos)
    const tiempoAlucinacion = Math.floor(Math.random() * 7000) + 8000 // 8 a 15 seg
    repararGames[from].hallucinationTimer = setTimeout(async () => {
        const game = repararGames[from]
        if (!game || game.fase < 1) return

        await sock.sendMessage(from, { 
            text: `👻 *¡ALUCINACIÓN PHANTOM!* 👻\nUna figura distorsionada aparece en la esquina...\n¡Rápido! Escribe *!mirarafuera* para ignorarla y seguir trabajando.\nSi no respondes en 10 segundos... algo malo pasará.` 
        })

        // Si no ignora la alucinación → jumpscare (texto)
        game.phantomTimeout = setTimeout(async () => {
            if (repararGames[from]) {
                await sock.sendMessage(from, { 
                    text: `💀 *¡LOS SPRINGLOCKS SE ACTIVARON!* 💀\nLa alucinación te distrajo... escuchas un *CLANK* metálico y un grito ahogado.\nSpringtrap se mueve solo y te atrapa.\n\n¡Fallaste! Intenta de nuevo más tarde.` 
                })
                delete repararGames[from]
            }
        }, 10000)
    }, tiempoAlucinacion)
}

// Avanzar en la reparación
if (text.toLowerCase() === "!soldar") {
    const game = repararGames[from]
    if (!game) return

    game.fase = 1
    await sock.sendMessage(from, { 
        text: `✅ *¡Soldaste la primera pieza!*\nEl metal chispea y se une... pero el traje vibra levemente.\n\n🔩 Siguiente paso: escribe *!atornillar* para fijar el brazo.` 
    })
}

if (text.toLowerCase() === "!atornillar") {
    const game = repararGames[from]
    if (!game || game.fase !== 1) return

    game.fase = 2
    await sock.sendMessage(from, { 
        text: `✅ *¡Atornillaste el brazo correctamente!*\nLos tornillos entran con un chirrido oxidado.\n\n⚠️ Último paso (el más peligroso): escribe *!springlock* para ajustar los resortes internos.\n¡Un error aquí y todo termina mal!` 
    })
}

if (text.toLowerCase() === "!springlock") {
    const game = repararGames[from]
    if (!game || game.fase !== 2) return

    // Limpia timers para evitar jumpscare pendiente
    clearTimeout(game.hallucinationTimer)
    clearTimeout(game.phantomTimeout)

    ensureUser(sender)
    economy[sender].fazcoins += 28
    await addXP(sender, 40, sock, from)
    saveEconomy()

    await sock.sendMessage(from, { 
        text: `🏆 *¡ÉXITO TOTAL!* 🏆\nAjustaste los springlocks perfectamente.\nPor un momento... Springtrap parece controlado. Sus ojos brillan débilmente, pero no se mueve.\n\n¡Lograste lo imposible!\n\n💰 +28 Fazcoins\n⭐ +40 XP` 
    })

    delete repararGames[from]
}

// Ignorar alucinación
if (text.toLowerCase() === "!mirarafuera") {
    const game = repararGames[from]
    if (!game || !game.phantomTimeout) return

    clearTimeout(game.phantomTimeout)
    await sock.sendMessage(from, { 
        text: `✅ *Ignoraste la alucinación.*\nLa figura phantom se desvanece en el humo...\n¡Sigue reparando con cuidado!` 
    })
}

if (text.toLowerCase() === "!escapegrupo") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🪢 Springtrap")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🪢 Springtrap." })
    }

    if (escapeGrupoGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay un Escape Colectivo activo en este chat." })
    }

    escapeGrupoGames[from] = { players: [sender], progress: 0 }

    await sock.sendMessage(from, { text: "🏃‍♂️ *Escape Colectivo de Springtrap* iniciado.\nSe necesitan al menos 2 jugadores. Usa *!unirsescape* para unirte." })
}

if (text.toLowerCase() === "!unirsescape") {
    const game = escapeGrupoGames[from]
    if (!game) return

    if (game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "⚠️ Ya estás en el escape." })
    }

    game.players.push(sender)
    await sock.sendMessage(from, { text: `✅ Te uniste al Escape Colectivo.\nJugadores: ${game.players.length}` })

    if (game.players.length >= 2) {
        await sock.sendMessage(from, { text: "⚠️ ¡Springtrap se acerca! Todos usen *!escapar* para avanzar." })
    }
}

if (text.toLowerCase() === "!escapar") {
    const game = escapeGrupoGames[from]
    if (!game) return

    if (!game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "❌ No estás en este juego. Usa *!unirsescape*." })
    }

    game.progress += 1
    if (game.progress >= game.players.length * 2) { // Ej. 4 acciones para 2 jugadores
        const reward = 20
        const xp = 25
        for (const p of game.players) {
            ensureUser(p)
            economy[p].fazcoins += reward
            await addXP(p, xp, sock, from)
        }
        saveEconomy()
        await sock.sendMessage(from, { text: `🏆 ¡Escaparon juntos de Springtrap! Cada jugador ganó *${reward} Fazcoins* 💰 y *${xp} XP* ⭐.` })
        delete escapeGrupoGames[from]
    } else {
        await sock.sendMessage(from, { text: `🏃 Están escapando... progreso: ${game.progress}/${game.players.length * 2}` })
    }
}

if (text.toLowerCase() === "!caza") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🪢 Springtrap")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🪢 Springtrap." })
    }

    if (cazaSpringGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay una Caza a Springtrap activa." })
    }

    cazaSpringGames[from] = { players: [sender], progress: 0 }

    await sock.sendMessage(from, { text: "🕵️‍♂️ *Caza a Springtrap* iniciada.\nSe necesitan al menos 2 jugadores. Usa *!unirsecaza* para unirte." })
}

if (text.toLowerCase() === "!unirsecaza") {
    const game = cazaSpringGames[from]
    if (!game) return

    if (game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "⚠️ Ya estás en la caza." })
    }

    game.players.push(sender)
    await sock.sendMessage(from, { text: `✅ Te uniste a la Caza.\nJugadores: ${game.players.length}` })

    if (game.players.length >= 2) {
        await sock.sendMessage(from, { text: "⚠️ ¡Springtrap se esconde! Usen *!cazar* para avanzar." })
    }
}

if (text.toLowerCase() === "!cazar") {
    const game = cazaSpringGames[from]
    if (!game) return

    if (!game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "❌ No estás en este juego. Usa *!unirsecaza*." })
    }

    game.progress += 1
    if (game.progress >= game.players.length * 3) { // Ej. 6 acciones para 2 jugadores
        const reward = 25
        const xp = 30
        for (const p of game.players) {
            ensureUser(p)
            economy[p].fazcoins += reward
            await addXP(p, xp, sock, from)
        }
        saveEconomy()
        await sock.sendMessage(from, { text: `🏆 ¡Cazaron a Springtrap! Cada jugador ganó *${reward} Fazcoins* 💰 y *${xp} XP* ⭐.` })
        delete cazaSpringGames[from]
    } else {
        await sock.sendMessage(from, { text: `🕵️ Están cazando... progreso: ${game.progress}/${game.players.length * 3}` })
    }
}

// 🎮 Juego cooperativo del rango 🪢 Springtrap - Sobrevivir al Incendio
if (text.toLowerCase() === "!incendiospring") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🪢 Springtrap")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🪢 Springtrap." })
    }

    if (incendioSpringGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay un incendio activo en este chat. ¡Ayuden a apagarlo!" })
    }

    incendioSpringGames[from] = {
        players: new Set(),          // Jugadores que participan
        agua: 0,                     // Cubos de agua lanzados
        needed: 6,                   // Necesitan 6 cubos en total
        fuego: 0                     // Nivel de fuego (sube con el tiempo)
    }

    await sock.sendMessage(from, { 
        text: "🔥 *¡INCENDIO PROVOCADO POR SPRINGTRAP!*\nEl lugar está en llamas y Springtrap se acerca entre el humo.\n\n¡Todos deben ayudar!\n👉 Usa *!lanzaragua* para arrojar un cubo de agua.\nNecesitan *6 cubos* antes de que el fuego llegue a 5." 
    })

    // El fuego crece cada 8 segundos
    incendioSpringGames[from].fireInterval = setInterval(async () => {
        const game = incendioSpringGames[from]
        if (!game) return

        game.fuego++

        if (game.fuego >= 5) {
            clearInterval(game.fireInterval)
            await sock.sendMessage(from, { 
                video: { url: "./media/springtrap/jumpscare.gif" }, 
                gifPlayback: true, 
                caption: "💀 El incendio los atrapó... ¡Springtrap los alcanzó entre las llamas!" 
            })
            delete incendioSpringGames[from]
            return
        }

        await sock.sendMessage(from, { 
            text: `🔥 ¡El fuego crece! Nivel: ${game.fuego}/5\n🚒 Cubos de agua lanzados: ${game.agua}/${game.needed}\n¡Rápido, usen *!lanzaragua*!` 
        })
    }, 8000)
}

if (text.toLowerCase() === "!lanzaragua") {
    const game = incendioSpringGames[from]
    if (!game) {
        return await sock.sendMessage(from, { text: "❌ No hay ningún incendio activo. Usa *!incendiospring* para empezar." })
    }

    // Un jugador solo puede lanzar agua una vez por ronda (para que todos participen)
    if (game.players.has(sender)) {
        return await sock.sendMessage(from, { text: "⚠️ Ya lanzaste tu cubo de agua. ¡Deja que otros ayuden!" })
    }

    game.players.add(sender)
    game.agua++

    await sock.sendMessage(from, { 
        text: `💦 ¡@${sender.split("@")[0]} lanzó un cubo de agua!\n🔥 Fuego: ${game.fuego}/5 | 🚒 Agua: ${game.agua}/${game.needed}`, 
        mentions: [sender] 
    })

    // ¡Victoria!
    if (game.agua >= game.needed) {
        clearInterval(game.fireInterval)

        const rewardCoins = 30
        const rewardXP = 40

        for (const player of game.players) {
            ensureUser(player)
            economy[player].fazcoins += rewardCoins
            await addXP(player, rewardXP, sock, from)
        }
        saveEconomy()

        await sock.sendMessage(from, { 
            text: `🧯 ¡LOGARON APAGAR EL INCENDIO A TIEMPO!\nSpringtrap huyó frustrado.\n\n🏆 Cada héroe ganó *${rewardCoins} Fazcoins* 💰 y *${rewardXP} XP* ⭐` 
        })
        delete incendioSpringGames[from]
    }
}

// 🎮 Juego individual del rango 🪢 Springtrap - Secuencia de Springlocks
if (text.toLowerCase() === "!secuenciaspring") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🪢 Springtrap")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🪢 Springtrap." })
    }

    if (secuenciaSpringGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya estás resolviendo una secuencia de springlocks aquí." })
    }

    // Genera secuencia aleatoria de 3 pasos
    const secuencia = [
        Math.floor(Math.random() * 3) + 1,
        Math.floor(Math.random() * 3) + 1,
        Math.floor(Math.random() * 3) + 1
    ]

    secuenciaSpringGames[from] = {
        secuencia: secuencia,
        player: sender
    }

    // Emojis visuales para la secuencia
    const emojis = {1: "⬅️ Izquierda", 2: "🔄 Centro", 3: "➡️ Derecha"}
    const secuenciaVisual = secuencia.map(num => emojis[num]).join(" → ")

    await sock.sendMessage(from, { 
        text: `🔒 *Secuencia de Springlocks* 🔒\nEscuchas los clics metálicos dentro del traje...\n\nSecuencia detectada:\n${secuenciaVisual}\n\n¡Repite exactamente con números!\n👉 *!secuencia 1 2 3*\n(1=izquierda, 2=centro, 3=derecha)\n\n¡Tienes 20 segundos antes de que fallen!` 
    })

    // Timer de pérdida
    secuenciaSpringGames[from].timer = setTimeout(async () => {
        if (secuenciaSpringGames[from]) {
            await sock.sendMessage(from, { 
                video: { url: "./media/springtrap/jumpscare.gif" }, 
                gifPlayback: true, 
                caption: "💀 ¡Demasiado tarde! Los springlocks se activaron solos..." 
            })
            delete secuenciaSpringGames[from]
        }
    }, 20000)
}

if (text.toLowerCase().startsWith("!secuencia ")) {
    const game = secuenciaSpringGames[from]
    if (!game) {
        return await sock.sendMessage(from, { text: "❌ No hay secuencia activa. Usa *!secuenciaspring* para empezar." })
    }

    clearTimeout(game.timer)

    const inputStr = text.slice(11).trim()  // Después de "!secuencia "
    const input = inputStr.split(/\s+/).map(n => parseInt(n)).filter(n => !isNaN(n))

    if (input.length !== 3 || input.some(n => n < 1 || n > 3)) {
        await sock.sendMessage(from, { 
            video: { url: "./media/springtrap/jumpscare.gif" }, 
            gifPlayback: true, 
            caption: "❌ ¡Secuencia inválida! Los resortes fallaron..." 
        })
        delete secuenciaSpringGames[from]
        return
    }

    if (input.toString() === game.secuencia.toString()) {
        ensureUser(sender)
        economy[sender].fazcoins += 26
        await addXP(sender, 36, sock, from)
        saveEconomy()

        await sock.sendMessage(from, { 
            text: `✅ ¡Secuencia perfecta! Los springlocks quedaron desactivados.\nSpringtrap permanece inmóvil...\n\n🏆 Ganaste *26 Fazcoins* 💰 y *36 XP* ⭐` 
        })
    } else {
        await sock.sendMessage(from, { 
            video: { url: "./media/springtrap/jumpscare.gif" }, 
            gifPlayback: true, 
            caption: "💀 ¡Error en la secuencia! Los springlocks se cerraron de golpe..." 
        })
    }

    delete secuenciaSpringGames[from]
}

if (text.toLowerCase() === "!ausente") {
    ausenteData.activo = true
    ausenteData.hora = new Date().toISOString()
    avisosEnviados.clear()  // Limpia los avisos para empezar de nuevo
    saveAusente()
    await sock.sendMessage(from, { text: "🟢 Modo ausente ACTIVADO" })
    return
}

if (text.toLowerCase() === "!apagar") {
    ausenteData.activo = false
    ausenteData.hora = null
    avisosEnviados.clear()
    saveAusente()
    await sock.sendMessage(from, { text: "🔴 Modo ausente DESACTIVADO" })
    return
}

// !activar - Activa el bot en el grupo actual (solo dueños)
if (text.toLowerCase() === "!activar") {
    if (!isGroup) {
        await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." })
        return
    }
    if (!isOwner(sender)) {
        await sock.sendMessage(from, { text: "Solo dueños pueden usar este comando." })
        return
    }

    if (gruposPermitidos.includes(from)) {
        await sock.sendMessage(from, { text: "Este grupo ya está activado." })
    } else {
        gruposPermitidos.push(from)
        saveGrupos()
        await sock.sendMessage(from, { text: "🟢 Bot ACTIVADO en este grupo.\nAhora responderé aquí." })
    }
    return
}

// !desactivar - Desactiva el bot en el grupo actual
if (text.toLowerCase() === "!desactivar") {
    if (!isGroup) {
        await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." })
        return
    }
    if (!isOwner(sender)) {
        await sock.sendMessage(from, { text: "Solo dueños pueden usar este comando." })
        return
    }

    const index = gruposPermitidos.indexOf(from)
    if (index === -1) {
        await sock.sendMessage(from, { text: "Este grupo no está activado." })
    } else {
        gruposPermitidos.splice(index, 1)
        saveGrupos()
        await sock.sendMessage(from, { text: "🔴 Bot DESACTIVADO en este grupo.\nNo responderé aquí hasta que lo actives de nuevo." })
    }
    return
}

// !listagrupos - Muestra los grupos activados (solo dueños)
if (text.toLowerCase() === "!listagrupos") {
    if (!isOwner(sender)) {
        await sock.sendMessage(from, { text: "Solo dueños pueden usar este comando." })
        return
    }

    if (gruposPermitidos.length === 0) {
        await sock.sendMessage(from, { text: "No hay grupos activados." })
    } else {
        let lista = "🟢 Grupos donde el bot está activado:\n"
        gruposPermitidos.forEach((jid, i) => {
            lista += `${i + 1}. ${jid.split('@')[0]}\n`
        })
        await sock.sendMessage(from, { text: lista })
    }
    return
}

// #activaranti - Activa el anti-eliminación en el grupo actual
if (text.toLowerCase() === "#activaranti") {
    if (!isGroup) {
        await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." });
        return;
    }
    if (!isOwner(sender)) {
        await sock.sendMessage(from, { text: "Solo dueños pueden usar este comando." });
        return;
    }

    antiEliminacionGrupos[from] = true;
    saveAntiEliminacion();
    await sock.sendMessage(from, { text: "🟢 Anti-eliminación ACTIVADO en este grupo.\nAhora reenvío mensajes eliminados (excepto por admins)." });
    return;
}

// #desactivaranti - Desactiva el anti-eliminación en el grupo actual
if (text.toLowerCase() === "#desactivaranti") {
    if (!isGroup) {
        await sock.sendMessage(from, { text: "Este comando solo funciona en grupos." });
        return;
    }
    if (!isOwner(sender)) {
        await sock.sendMessage(from, { text: "Solo dueños pueden usar este comando." });
        return;
    }

    antiEliminacionGrupos[from] = false;
    saveAntiEliminacion();
    await sock.sendMessage(from, { text: "🔴 Anti-eliminación DESACTIVADO en este grupo.\nLos mensajes eliminados no se reenviarán." });
    return;
}

// 🎮 Cupcake Run (Chica - individual)
if (text.toLowerCase() === "!cupcakerun") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🐤 Chica")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐤 Chica." })
    }

    if (cupcakeRunGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya tienes un Cupcake Run activo aquí." })
    }

    cupcakeRunGames[from] = { caught: 0, missed: 0, player: sender }

    await sock.sendMessage(from, { text: "🧁 *Cupcake Run* iniciado. Escribe `!atrapar` cuando aparezca un cupcake." })

    cupcakeRunGames[from].interval = setInterval(async () => {
        const game = cupcakeRunGames[from]
        if (!game) return

        const appear = Math.random() < 0.7 // 70% aparece un cupcake
        if (appear) {
            game.waiting = true
            await sock.sendMessage(from, { text: "🧁 ¡Cupcake apareció! Escribe `!atrapar` rápido." })
            setTimeout(() => { if (game.waiting) game.missed++ }, 4000)
        }

        if (game.missed >= 3) {
            await sock.sendMessage(from, { text: "❌ Perdiste el *Cupcake Run*. Fallaste demasiados cupcakes." })
            clearInterval(game.interval)
            delete cupcakeRunGames[from]
        }
    }, 6000)
}

if (text.toLowerCase() === "!atrapar") {
    const game = cupcakeRunGames[from]
    if (!game) return

    if (game.waiting) {
        game.caught++
        game.waiting = false
        await sock.sendMessage(from, { text: `✅ Atrapaste un cupcake. Total atrapados: ${game.caught}` })
        if (game.caught >= 5) {
            ensureUser(sender)
            economy[sender].fazcoins += 12
            await addXP(sender, 18, sock, from)
            saveEconomy()
            await sock.sendMessage(from, { text: "🎉 ¡Ganaste el Cupcake Run! Obtienes *12 Fazcoins* 💰 y *18 XP* ⭐" })
            clearInterval(game.interval)
            delete cupcakeRunGames[from]
        }
    } else {
        await sock.sendMessage(from, { text: "❌ No hay cupcake que atrapar ahora." })
    }
}



// 🎮 Apaga y Prende la Luz (Chica - individual)
if (text.toLowerCase() === "!luzjuego") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🐤 Chica")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐤 Chica." })
    }

    if (luzGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya tienes un Apaga y Prende la Luz activo aquí." })
    }

    luzGames[from] = { fase: 0, player: sender }

    await sock.sendMessage(from, { text: "🔦 *Juego de la Luz* iniciado. Usa `!luz` para espantar a Chica cuando se acerque." })

    luzGames[from].interval = setInterval(async () => {
        const game = luzGames[from]
        if (!game) return

        game.fase++
        if (game.fase >= 3) {
            await sock.sendMessage(from, { text: "💀 Chica llegó hasta ti. Perdiste." })
            clearInterval(game.interval)
            delete luzGames[from]
            return
        }

        game.waiting = true
        await sock.sendMessage(from, { text: "⚠️ ¡Chica se acerca! Usa `!luz` ahora." })

        setTimeout(() => {
            if (game && game.waiting) {
                sock.sendMessage(from, { text: "💀 No usaste la luz a tiempo. Perdiste." })
                clearInterval(game.interval)
                delete luzGames[from]
            }
        }, 4000)
    }, 7000)
}

if (text.toLowerCase() === "!luz") {
    const game = luzGames[from]
    if (!game) return

    if (game.waiting) {
        game.waiting = false
        await sock.sendMessage(from, { text: "✅ Chica retrocedió gracias a la luz." })
        if (game.fase >= 2) {
            ensureUser(sender)
            economy[sender].fazcoins += 15
            await addXP(sender, 20, sock, from)
            saveEconomy()
            await sock.sendMessage(from, { text: "🎉 ¡Sobreviviste el Juego de la Luz! Ganaste *15 Fazcoins* 💰 y *20 XP* ⭐" })
            clearInterval(game.interval)
            delete luzGames[from]
        }
    } else {
        await sock.sendMessage(from, { text: "❌ Ahora no es momento de usar la luz." })
    }
}

// 🎮 Pizza Race (Chica - cooperativo)
if (text.toLowerCase().startsWith("!pizzarace ")) {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🐤 Chica")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐤 Chica." })
    }

    const args = text.split(" ")
    const opponent = args[1]?.replace(/[@+]/g, "") + "@s.whatsapp.net"

    if (!opponent || opponent === sender) {
        return await sock.sendMessage(from, { text: "⚠️ Debes mencionar a otro jugador para iniciar." })
    }

    if (pizzaRaceGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay una Pizza Race activa en este chat." })
    }

    pizzaRaceGames[from] = {
        players: [sender, opponent],
        progress: { [sender]: 0, [opponent]: 0 }
    }

    await sock.sendMessage(from, { text: `🍕 *Pizza Race* iniciada entre @${sender.split("@")[0]} y @${opponent.split("@")[0]}!\nUsen *!hornear* para avanzar.\nEl primero en hornear 5 veces gana.` , mentions: [sender, opponent] })
}

if (text.toLowerCase() === "!hornear") {
    const game = pizzaRaceGames[from]
    if (!game) return

    if (!game.players.includes(sender)) return

    game.progress[sender]++
    if (game.progress[sender] >= 5) {
        ensureUser(sender)
        economy[sender].fazcoins += 20
        await addXP(sender, 25, sock, from)
        saveEconomy()
        await sock.sendMessage(from, { text: `🎉 @${sender.split("@")[0]} ganó la *Pizza Race*! 🏆\n+20 Fazcoins 💰 +25 XP ⭐`, mentions: [sender] })
        delete pizzaRaceGames[from]
    } else {
        await sock.sendMessage(from, { text: `🔥 @${sender.split("@")[0]} horneó una pizza. Total: ${game.progress[sender]}/5.`, mentions: [sender] })
    }
}

// 🎮 Cocina Loca (Chica - cooperativo)
if (text.toLowerCase().startsWith("!cocinaloca ")) {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🐤 Chica")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐤 Chica." })
    }

    const args = text.split(" ")
    const partner = args[1]?.replace(/[@+]/g, "") + "@s.whatsapp.net"

    if (!partner || partner === sender) {
        return await sock.sendMessage(from, { text: "⚠️ Debes mencionar a un compañero para cocinar juntos." })
    }

    if (cocinaLocaGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay una Cocina Loca activa en este chat." })
    }

    cocinaLocaGames[from] = {
        players: [sender, partner],
        steps: 0
    }

    await sock.sendMessage(from, { text: `👩‍🍳 *Cocina Loca* iniciada entre @${sender.split("@")[0]} y @${partner.split("@")[0]}!\nUsen *!cocinar* juntos 6 veces para completar el platillo.` , mentions: [sender, partner] })
}

if (text.toLowerCase() === "!cocinar") {
    const game = cocinaLocaGames[from]
    if (!game) return

    if (!game.players.includes(sender)) return

    game.steps++
    if (game.steps >= 6) {
        for (let player of game.players) {
            ensureUser(player)
            economy[player].fazcoins += 15
            await addXP(player, 20, sock, from)
        }
        saveEconomy()
        await sock.sendMessage(from, { text: `🎉 ¡@${game.players[0].split("@")[0]} y @${game.players[1].split("@")[0]} completaron la *Cocina Loca*! 🍲\n+15 Fazcoins 💰 +20 XP ⭐ cada uno.`, mentions: game.players })
        delete cocinaLocaGames[from]
    } else {
        await sock.sendMessage(from, { text: `🥘 Paso ${game.steps}/6 completado en la cocina.` })
    }
}

// 🎮 Sobrevive la Noche (Chica - cooperativo)
if (text.toLowerCase().startsWith("!noche ")) {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🐤 Chica")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐤 Chica." })
    }

    const args = text.split(" ")
    const friend = args[1]?.replace(/[@+]/g, "") + "@s.whatsapp.net"

    if (!friend || friend === sender) {
        return await sock.sendMessage(from, { text: "⚠️ Debes mencionar a un amigo para sobrevivir la noche." })
    }

    if (sobrevivirNocheGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay un juego de Sobrevive la Noche activo aquí." })
    }

    sobrevivirNocheGames[from] = {
        players: [sender, friend],
        rounds: 0
    }

    await sock.sendMessage(from, { text: `🌙 *Sobrevive la Noche* iniciado entre @${sender.split("@")[0]} y @${friend.split("@")[0]}!\nUsen *!vigilar* para pasar las horas.\nSobrevivan 5 rondas.` , mentions: [sender, friend] })
}

if (text.toLowerCase() === "!vigilar") {
    const game = sobrevivirNocheGames[from]
    if (!game) return

    if (!game.players.includes(sender)) return

    game.rounds++
    if (game.rounds >= 5) {
        for (let player of game.players) {
            ensureUser(player)
            economy[player].fazcoins += 25
            await addXP(player, 30, sock, from)
        }
        saveEconomy()
        await sock.sendMessage(from, { text: `🎉 ¡Sobrevivieron la noche! 🌙\n@${game.players[0].split("@")[0]} y @${game.players[1].split("@")[0]} ganaron *25 Fazcoins* 💰 y *30 XP* ⭐ cada uno.`, mentions: game.players })
        delete sobrevivirNocheGames[from]
    } else {
        await sock.sendMessage(from, { text: `🕒 Han pasado ${game.rounds}/5 horas de la noche...` })
    }
}

// 🎮 Juego individual del rango 🐰 Bonnie - Secuencia Musical
if (text.toLowerCase() === "!musica") {
       ensureUser(sender)
    const user = economy[sender]

      if (!hasAccessToGame(user, "🐰 Bonnie")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐰 Bonnie." })
    }

    if (!bonnieMusicGames[from]) {
        const sequence = ["🎵", "🥁", "🎸"]
        bonnieMusicGames[from] = { sequence, step: 0 }

        await sock.sendMessage(from, { text: `🎶 *Secuencia Musical*\nRepite esta secuencia: ${sequence.join(" ")}` })
    }
}

if (text.startsWith("!repetir ")) {
    const game = bonnieMusicGames[from]
    if (!game) return

    const answer = text.replace("!repetir ", "").trim().split(" ")
    if (JSON.stringify(answer) === JSON.stringify(game.sequence)) {
        economy[sender].fazcoins += 10
        await addXP(sender, 15, sock, from)
        saveEconomy()

        await sock.sendMessage(from, { text: "✅ ¡Correcto! Tocaste la melodía y ganaste *10 Fazcoins* 💰 y *15 XP* ⭐" })
    } else {
        await sock.sendMessage(from, { text: "❌ La secuencia está mal. Intenta de nuevo." })
    }
    delete bonnieMusicGames[from]
}

// 🎮 Juego individual del rango 🐰 Bonnie - Guitarra Desafinada
if (text.toLowerCase() === "!guitarra") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🐰 Bonnie")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐰 Bonnie." })
    }

    if (!bonnieGuitarGames[from]) {
        const correctString = Math.floor(Math.random() * 6) + 1
        bonnieGuitarGames[from] = { correct: correctString }

        await sock.sendMessage(from, { text: "🎸 *Guitarra Desafinada*\nElige qué cuerda ajustar con `!ajustar [1-6]`" })
    }
}

if (text.startsWith("!ajustar ")) {
    const game = bonnieGuitarGames[from]
    if (!game) return

    const choice = parseInt(text.split(" ")[1])
    if (choice === game.correct) {
        economy[sender].fazcoins += 12
        await addXP(sender, 20, sock, from)
        saveEconomy()

        await sock.sendMessage(from, { text: "✅ ¡Correcto! Ajustaste la cuerda adecuada.\nGanaste *12 Fazcoins* 💰 y *20 XP* ⭐" })
    } else {
        await sock.sendMessage(from, { text: "❌ Esa cuerda no era la correcta. La guitarra sigue desafinada." })
    }
    delete bonnieGuitarGames[from]
}

// 🎮 Juego individual del rango 🐰 Bonnie - Juego de la Linterna
if (text.toLowerCase() === "!linterna") {
    ensureUser(sender)
    const user = economy[sender]
    if (!hasAccessToGame(user, "🐰 Bonnie")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐰 Bonnie." })
    }

    if (!bonnieFlashlightGames[from]) {
        const objects = ["🔑 Llave", "🎸 Guitarra", "👻 Sombra"]
        const hidden = objects[Math.floor(Math.random() * objects.length)]
        bonnieFlashlightGames[from] = { hidden }

        await sock.sendMessage(from, { text: "🔦 *Juego de la Linterna*\nUsa `!buscar [objeto]` para intentar encontrar lo que está escondido.\nOpciones: Llave, Guitarra, Sombra." })
    }
}

if (text.startsWith("!buscar ") && bonnieFlashlightGames[from]) {
    const game = bonnieFlashlightGames[from]

    const guess = text.replace("!buscar ", "").trim()
    if (game.hidden.includes(guess)) {
        economy[sender].fazcoins += 15
        await addXP(sender, 25, sock, from)
        saveEconomy()

        await sock.sendMessage(from, { text: `✅ ¡Encontraste ${game.hidden}! Ganaste *15 Fazcoins* 💰 y *25 XP* ⭐` })
    } else {
        await sock.sendMessage(from, { text: "❌ No encontraste nada, sigue buscando..." })
    }
    delete bonnieFlashlightGames[from]
    return
}

// 🤝 Juego cooperativo del rango 🐰 Bonnie - Dúo Musical
if (text.toLowerCase() === "!duo") {
    ensureUser(sender)
    const user = economy[sender]
    if (!hasAccessToGame(user, "🐰 Bonnie")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐰 Bonnie." })
    }

    if (bonnieDuoGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay un dúo en progreso. Usa `!unirme` para participar." })
    }

    bonnieDuoGames[from] = { players: [sender] }

    await sock.sendMessage(from, { text: "🎶 *Dúo Musical* 🎶\nUn jugador comenzó el dúo.\nOtro jugador puede unirse con `!unirme`." })
}

if (text.toLowerCase() === "!unirme") {
    const game = bonnieDuoGames[from]
    if (!game) return

    if (game.players.length >= 2) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay suficientes jugadores para este dúo." })
    }

    if (game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "⚠️ Ya estás en este dúo." })
    }

    game.players.push(sender)

    // Ambos ganan recompensa
    for (const player of game.players) {
        ensureUser(player)
        economy[player].fazcoins += 20
        await addXP(player, 30, sock, from)
    }
    saveEconomy()

    await sock.sendMessage(from, { text: "✅ ¡El dúo musical fue un éxito! Ambos ganaron *20 Fazcoins* 💰 y *30 XP* ⭐" })
    delete bonnieDuoGames[from]
}

// 🤝 Juego cooperativo del rango 🐰 Bonnie - Banda Completa
if (text.toLowerCase() === "!banda") {
    ensureUser(sender)
    const user = economy[sender]
    if (!hasAccessToGame(user, "🐰 Bonnie")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐰 Bonnie." })
    }

    if (!bonnieBandGames[from]) {
        bonnieBandGames[from] = { players: [], needed: 3 }
        await sock.sendMessage(from, { text: "🥁 *Banda Completa* 🎸\nSe necesitan 3 músicos.\nUsa `!tocar` para unirte." })
    }
}

if (text.toLowerCase() === "!tocar") {
    const game = bonnieBandGames[from]
    if (!game) return

    if (game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "⚠️ Ya estás en esta banda." })
    }

    game.players.push(sender)

    if (game.players.length >= game.needed) {
        // Recompensar a todos
        for (const player of game.players) {
            ensureUser(player)
            economy[player].fazcoins += 25
            await addXP(player, 35, sock, from)
        }
        saveEconomy()

        await sock.sendMessage(from, { text: "🎶 ¡La banda tocó increíble! Cada músico ganó *25 Fazcoins* 💰 y *35 XP* ⭐" })
        delete bonnieBandGames[from]
    } else {
        await sock.sendMessage(from, { text: `🎸 ${game.players.length}/3 músicos en la banda. Faltan ${game.needed - game.players.length}.` })
    }
}

// 🤝 Juego cooperativo del rango 🐰 Bonnie - Afinar en Equipo
if (text.toLowerCase() === "!afinar") {
    ensureUser(sender)
    const user = economy[sender]
    if (!hasAccessToGame(user, "🐰 Bonnie")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐰 Bonnie." })
    }

    if (!bonnieTuneGames[from]) {
        bonnieTuneGames[from] = { players: [], needed: 2 }
        await sock.sendMessage(from, { text: "🎸 *Afinar en Equipo*\nSe necesitan 2 jugadores.\nUsa `!ajustar` para unirte." })
    }
}

if (text.toLowerCase() === "!ajustar") {
    const game = bonnieTuneGames[from]
    if (!game) return

    if (game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "⚠️ Ya estás en este equipo de afinación." })
    }

    game.players.push(sender)

    if (game.players.length >= game.needed) {
        // Recompensar a todos
        for (const player of game.players) {
            ensureUser(player)
            economy[player].fazcoins += 18
            await addXP(player, 28, sock, from)
        }
        saveEconomy()

        await sock.sendMessage(from, { text: "✅ ¡La guitarra quedó perfectamente afinada! Ambos ganaron *18 Fazcoins* 💰 y *28 XP* ⭐" })
        delete bonnieTuneGames[from]
    } else {
        await sock.sendMessage(from, { text: `🎶 ${game.players.length}/2 jugadores listos para afinar.` })
    }
}


//Juego de Carrera Foxy para el rango Foxy (individual)
if (text.toLowerCase() === "!carrerafoxy") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🦊 Foxy")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🦊 Foxy." })
    }

    if (carreraFoxyGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya tienes una Carrera Pirata activa." })
    }

    carreraFoxyGames[from] = { fase: 0, player: sender }
    await sock.sendMessage(from, { text: "🏃‍♂️ *Carrera Pirata iniciada*.\nPrepárate para reaccionar con los comandos: *!saltar*, *!agacharse*, *!girar*." })

    // iniciar primer reto
    carreraFoxyGames[from].fase = 1
    await sock.sendMessage(from, { text: "⚠️ ¡Obstáculo! Escribe *!saltar* rápido." })

    // tiempo límite
    setTimeout(async () => {
        const game = carreraFoxyGames[from]
        if (game && game.fase === 1) {
            await sock.sendMessage(from, { video: { url: "./media/foxy/jumpscare.gif" }, gifPlayback: true, caption: "💀 ¡Fallaste en la carrera, Foxy te atrapó!" })
            delete carreraFoxyGames[from]
        }
    }, 7000)
}

if (["!saltar", "!agacharse", "!girar"].includes(text.toLowerCase())) {
    const game = carreraFoxyGames[from]
    if (!game) return

    // lógica simple de fases
    if (game.fase === 1 && text.toLowerCase() === "!saltar") {
        game.fase = 2
        await sock.sendMessage(from, { text: "✅ Saltaste con éxito.\n⚠️ Nuevo obstáculo: escribe *!agacharse*." })

        setTimeout(async () => {
            if (game && game.fase === 2) {
                await sock.sendMessage(from, { video: { url: "./media/foxy/jumpscare.gif" }, gifPlayback: true, caption: "💀 ¡Fallaste en la carrera, Foxy te atrapó!" })
                delete carreraFoxyGames[from]
            }
        }, 7000)
    }
    else if (game.fase === 2 && text.toLowerCase() === "!agacharse") {
        game.fase = 3
        await sock.sendMessage(from, { text: "✅ Te agachaste.\n⚠️ Último obstáculo: escribe *!girar*." })

        setTimeout(async () => {
            if (game && game.fase === 3) {
                await sock.sendMessage(from, { video: { url: "./media/foxy/jumpscare.gif" }, gifPlayback: true, caption: "💀 ¡Fallaste en la carrera, Foxy te atrapó!" })
                delete carreraFoxyGames[from]
            }
        }, 7000)
    }
    else if (game.fase === 3 && text.toLowerCase() === "!girar") {
        ensureUser(sender)
        economy[sender].fazcoins += 20
        await addXP(sender, 25, sock, from)
        saveEconomy()

        await sock.sendMessage(from, { text: "🏆 ¡Terminaste la Carrera Pirata!\nGanaste *20 Fazcoins* 💰 y *25 XP* ⭐" })
        delete carreraFoxyGames[from]
    }
}


//Tesoro Foxy
if (text.toLowerCase() === "!tesorofoxy") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🦊 Foxy")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🦊 Foxy." })
    }

    tesoroFoxyGames[from] = { player: sender }
    await sock.sendMessage(from, { text: "💰 *Tesoro Maldito*.\nElige un cofre: `!abrir 1`, `!abrir 2`, `!abrir 3`." })
}

if (text.toLowerCase().startsWith("!abrir")) {
    const game = tesoroFoxyGames[from]
    if (!game) return

    const eleccion = text.split(" ")[1]
    if (!["1","2","3"].includes(eleccion)) return

    const resultado = Math.random()
    if (resultado < 0.3) {
        await sock.sendMessage(from, { video: { url: "./media/foxy/jumpscare.gif" }, gifPlayback: true, caption: "💀 El cofre estaba maldito, Foxy te atrapó." })
    } else {
        const coins = 10 + Math.floor(Math.random() * 15)
        const xp = 10 + Math.floor(Math.random() * 20)
        ensureUser(sender)
        economy[sender].fazcoins += coins
        await addXP(sender, xp, sock, from)
        saveEconomy()

        await sock.sendMessage(from, { text: `🏆 ¡Encontraste tesoro!\nGanaste *${coins} Fazcoins* 💰 y *${xp} XP* ⭐` })
    }
    delete tesoroFoxyGames[from]
}


//Emboscada de foxy rango Foxy.
if (text.toLowerCase() === "!emboscadafoxy") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🦊 Foxy")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🦊 Foxy." })
    }

    emboscadaFoxyGames[from] = { player: sender }
    await sock.sendMessage(from, { text: "⚔️ *Emboscada de Foxy*.\nElige: `!pelear` o `!escapar`." })
}

if (["!pelear", "!escapar"].includes(text.toLowerCase())) {
    const game = emboscadaFoxyGames[from]
    if (!game) return

    const eleccion = text.toLowerCase()
    const resultado = Math.random()

    if ((eleccion === "!pelear" && resultado < 0.5) || (eleccion === "!escapar" && resultado < 0.5)) {
        await sock.sendMessage(from, { video: { url: "./media/foxy/jumpscare.gif" }, gifPlayback: true, caption: "💀 Foxy ganó la emboscada." })
    } else {
        const coins = 15
        const xp = 20
        ensureUser(sender)
        economy[sender].fazcoins += coins
        await addXP(sender, xp, sock, from)
        saveEconomy()

        await sock.sendMessage(from, { text: `🏆 Sobreviviste a la emboscada.\nGanaste *${coins} Fazcoins* 💰 y *${xp} XP* ⭐` })
    }
    delete emboscadaFoxyGames[from]
}


//Cooperativo Rango Foxy.
if (text.toLowerCase() === "!barcofoxy") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🦊 Foxy")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🦊 Foxy." })
    }

    if (barcoFoxyGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay un Barco Pirata activo en este chat." })
    }

    barcoFoxyGames[from] = { players: [sender], progress: 0 }
    await sock.sendMessage(from, { text: "🏴‍☠️ *Barco Pirata iniciado*.\nMínimo 2 jugadores.\nUsa `!unirsebarco` para unirte." })
}

if (text.toLowerCase() === "!unirsebarco") {
    const game = barcoFoxyGames[from]
    if (!game) return

    if (game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "⚠️ Ya estás en el Barco Pirata." })
    }

    game.players.push(sender)
    await sock.sendMessage(from, { text: `✅ Te uniste al Barco Pirata.\nJugadores: ${game.players.length}` })
}

if (text.toLowerCase() === "!remar") {
    const game = barcoFoxyGames[from]
    if (!game) return

    if (!game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "❌ No estás en este juego. Usa `!unirsebarco`." })
    }

    game.progress += 1
    if (game.progress >= 6) {
        const reward = 20
        const xp = 25
        for (const p of game.players) {
            ensureUser(p)
            economy[p].fazcoins += reward
            await addXP(p, xp, sock, from)
        }
        saveEconomy()
        await sock.sendMessage(from, { text: `🏆 ¡El Barco Pirata llegó a su destino!\nCada jugador ganó *${reward} Fazcoins* 💰 y *${xp} XP* ⭐.` })
        delete barcoFoxyGames[from]
    } else {
        await sock.sendMessage(from, { text: `🚣‍♂️ Están remando... progreso: ${game.progress}/6` })
    }
}


// Cooperativo del rango Foxy
if (text.toLowerCase() === "!cazafoxy") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🦊 Foxy")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🦊 Foxy." })
    }

    if (cazaFoxyGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay una Caza del Tesoro activa en este chat." })
    }

    cazaFoxyGames[from] = { players: [sender], excavaciones: 0 }
    await sock.sendMessage(from, { text: "🗺️ *Caza del Tesoro iniciada*.\nMínimo 2 jugadores.\nUsa `!unirsecaza` para unirte." })
}

if (text.toLowerCase() === "!unirsecaza") {
    const game = cazaFoxyGames[from]
    if (!game) return

    if (game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "⚠️ Ya estás en esta Caza del Tesoro." })
    }

    game.players.push(sender)
    await sock.sendMessage(from, { text: `✅ Te uniste a la Caza del Tesoro.\nJugadores: ${game.players.length}` })
}

if (text.toLowerCase() === "!excavar") {
    const game = cazaFoxyGames[from]
    if (!game) return

    if (!game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "❌ No estás en este juego. Usa `!unirsecaza`." })
    }

    game.excavaciones++
    if (game.excavaciones >= 5) {
        const reward = 25
        const xp = 30
        for (const p of game.players) {
            ensureUser(p)
            economy[p].fazcoins += reward
            await addXP(p, xp, sock, from)
        }
        saveEconomy()
        await sock.sendMessage(from, { text: `🏆 ¡Encontraron el Tesoro Maldito!\nCada jugador ganó *${reward} Fazcoins* 💰 y *${xp} XP* ⭐.` })
        delete cazaFoxyGames[from]
    } else {
        await sock.sendMessage(from, { text: `⛏️ Están excavando... progreso: ${game.excavaciones}/5` })
    }
}


//Cooperativo de Rango Foxy
if (text.toLowerCase() === "!batallafoxy") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🦊 Foxy")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🦊 Foxy." })
    }

    if (batallaFoxyGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay una Batalla Naval activa en este chat." })
    }

    batallaFoxyGames[from] = { players: [sender], disparos: 0 }
    await sock.sendMessage(from, { text: "⚓ *Batalla Naval iniciada*.\nMínimo 2 jugadores.\nUsa `!unirsebatalla` para unirte." })
}

if (text.toLowerCase() === "!unirsebatalla") {
    const game = batallaFoxyGames[from]
    if (!game) return

    if (game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "⚠️ Ya estás en esta Batalla Naval." })
    }

    game.players.push(sender)
    await sock.sendMessage(from, { text: `✅ Te uniste a la Batalla Naval.\nJugadores: ${game.players.length}` })
}

if (text.toLowerCase() === "!disparar") {
    const game = batallaFoxyGames[from]
    if (!game) return

    if (!game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "❌ No estás en este juego. Usa `!unirsebatalla`." })
    }

    game.disparos++
    if (game.disparos >= 4) {
        const reward = 30
        const xp = 35
        for (const p of game.players) {
            ensureUser(p)
            economy[p].fazcoins += reward
            await addXP(p, xp, sock, from)
        }
        saveEconomy()
        await sock.sendMessage(from, { text: `🏆 ¡Hundieron al barco enemigo!\nCada jugador ganó *${reward} Fazcoins* 💰 y *${xp} XP* ⭐.` })
        delete batallaFoxyGames[from]
    } else {
        await sock.sendMessage(from, { text: `💥 Dispararon al barco enemigo... progreso: ${game.disparos}/4` })
    }
}

// 🎮 Juego individual: Sombras en el Pasillo
if (text.toLowerCase() === "!sombras") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🐻 Freddy")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐻 Freddy." })
    }

    if (sombrasGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya tienes un juego de *Sombras en el Pasillo* activo aquí." })
    }

    sombrasGames[from] = { player: sender }

    await sock.sendMessage(from, {
        text: "🌑 Te adentras en un pasillo oscuro...\nLas sombras se mueven. Escribe *!luzso* para encender tu linterna."
    })
}

if (text.toLowerCase() === "!luzso") {
    const game = sombrasGames[from]
    if (!game) return

    const win = Math.random() < 0.5
    if (win) {
        ensureUser(sender)
        economy[sender].fazcoins += 10
        await addXP(sender, 15, sock, from)
        saveEconomy()
        await sock.sendMessage(from, { text: "🔦 Lograste iluminar y las sombras huyeron.\nGanaste *10 Fazcoins* 💰 y *15 XP* ⭐" })
    } else {
        await sock.sendMessage(from, { text: "💀 La linterna falló... las sombras te atraparon." })
    }
    delete sombrasGames[from]
}

// 🎮 Juego individual: Campanas de Medianoche
if (text.toLowerCase() === "!campanas") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🐻 Freddy")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🐻 Freddy." })
    }

    if (campanasGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya tienes un juego de *Campanas de Medianoche* activo aquí." })
    }

    campanasGames[from] = { player: sender, pasos: 0 }

    await sock.sendMessage(from, {
        text: "🔔 La primera campanada de medianoche suena...\nEscribe *!escuchar* para resistir."
    })
}

if (text.toLowerCase() === "!escuchar") {
    const game = campanasGames[from]
    if (!game) return

    game.pasos++

    if (game.pasos >= 3) {
        ensureUser(sender)
        economy[sender].fazcoins += 15
        await addXP(sender, 25, sock, from)
        saveEconomy()
        await sock.sendMessage(from, { text: "🔔 Resististe todas las campanadas.\nGanaste *15 Fazcoins* 💰 y *25 XP* ⭐" })
        delete campanasGames[from]
    } else {
        await sock.sendMessage(from, {
            text: `🔔 Campanada ${game.pasos}...\nResiste escribiendo *!escuchar* nuevamente.`
        })
    }
}



// 🎮 Juego cooperativo: Puertas Encantadas
if (text.toLowerCase() === "!puertas") {
    if (puertasFreddyGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay unas *Puertas Encantadas* abiertas en este chat." })
    }

    puertasFreddyGames[from] = { players: [], abiertas: false }

    await sock.sendMessage(from, { text: "🚪 Las Puertas Encantadas aparecen...\nSe necesitan al menos 2 jugadores.\nUsa *!entrar* para unirte." })
}

if (text.toLowerCase() === "!entrar") {
    const game = puertasFreddyGames[from]
    if (!game) return

    if (game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "⚠️ Ya entraste a las Puertas Encantadas." })
    }

    game.players.push(sender)
    await sock.sendMessage(from, { text: `✅ ${sender} entró a las Puertas Encantadas.` })

    if (game.players.length >= 2 && !game.abiertas) {
        game.abiertas = true
        await sock.sendMessage(from, { text: "🚪 Las puertas se cierran detrás de ustedes...\nEscriban *!forzar* todos juntos para salir." })
    }
}

if (text.toLowerCase() === "!forzar") {
    const game = puertasFreddyGames[from]
    if (!game || !game.abiertas) return

    game.players = game.players.filter(p => p) // limpiar duplicados
    game.players.forEach(p => game[p] = game[p] || false)
    game[sender] = true

    const todos = game.players.every(p => game[p])
    if (todos) {
        for (const p of game.players) {
            ensureUser(p)
            economy[p].fazcoins += 15
            await addXP(p, 25, sock, from)
        }
        saveEconomy()
        await sock.sendMessage(from, { text: "💪 ¡Lograron forzar las puertas y escapar!\nTodos ganaron *15 Fazcoins* 💰 y *25 XP* ⭐" })
        delete puertasFreddyGames[from]
    }
}

// 🎮 Juego cooperativo: Ritual de Freddy
if (text.toLowerCase() === "!ritual") {
    if (ritualFreddyGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay un *Ritual de Freddy* activo en este chat." })
    }

    ritualFreddyGames[from] = { players: [], pasos: 0 }

    await sock.sendMessage(from, { text: "🔮 Ha comenzado el Ritual de Freddy.\nUsa *!invocar* para unirte.\nSe necesitan al menos 3 jugadores." })
}

if (text.toLowerCase() === "!invocar") {
    const game = ritualFreddyGames[from]
    if (!game) return

    if (game.players.includes(sender)) {
        return await sock.sendMessage(from, { text: "⚠️ Ya formas parte del ritual." })
    }

    game.players.push(sender)
    await sock.sendMessage(from, { text: `✨ ${sender} se unió al Ritual de Freddy.` })

    if (game.players.length >= 3) {
        game.pasos = 1
        await sock.sendMessage(from, { text: "🔮 El ritual comienza...\nTodos los jugadores deben escribir *!cantar*." })
    }
}

if (text.toLowerCase() === "!cantar") {
    const game = ritualFreddyGames[from]
    if (!game || game.pasos !== 1) return

    game[sender] = true

    const todos = game.players.every(p => game[p])
    if (todos) {
        for (const p of game.players) {
            ensureUser(p)
            economy[p].fazcoins += 20
            await addXP(p, 30, sock, from)
        }
        saveEconomy()
        await sock.sendMessage(from, { text: "🔮 ¡El Ritual de Freddy fue un éxito!\nTodos ganaron *20 Fazcoins* 💰 y *30 XP* ⭐" })
        delete ritualFreddyGames[from]
    }
}

if (text.toLowerCase() === "!mijid") {
    await sock.sendMessage(from, { text: `📌 Tu JID es: ${sender}` })
}

if (text.toLowerCase() === "!idgrupo") {
    if (!isGroup) {
        await sock.sendMessage(from, { text: "❌ Este comando solo funciona dentro de un grupo." })
    } else {
        await sock.sendMessage(from, { text: `📌 El JID de este grupo es:\n${from}` })
    }
}
   
if (text.toLowerCase() === "!dueños") {
    if (!isOwner(sender)) {
        return await sock.sendMessage(from, { text: "❌ No tienes permiso para ver la lista de dueños." })
    }

    const dueñosList = OWNERS.map((num, i) => `${i + 1}. ${num}`).join("\n")

    await sock.sendMessage(from, { 
        text: `👑 *Lista de Dueños del Bot:*\n\n${dueñosList}`
    })
}

if (text.toLowerCase() === "!admin") {
    // Buscar usuarios que tengan rango Administrador
    const admins = Object.entries(economy)
        .filter(([jid, data]) => data.rank === "Administrador")
        .map(([jid, data]) => data.adminNickname || "Sin apodo")

    if (admins.length === 0) {
        return await sock.sendMessage(from, { text: "⚠️ No hay administradores configurados." })
    }

    const adminList = admins.map((nick, i) => `${i + 1}. ${nick}`).join("\n")

    await sock.sendMessage(from, { 
        text: `👑 *Administradores:*\n\n${adminList}`
    })
}

// ✏️ Cambiar apodo de administrador
if (text.toLowerCase().startsWith("!setapodo")) {
  if (!isOwner(sender)) {
    return await sock.sendMessage(from, { text: "❌ No tienes permiso para usar este comando." })
  }

  const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid
  const args = text.split(" ").slice(1)

  if (!mentioned || mentioned.length === 0) {
    return await sock.sendMessage(from, { text: "⚠️ Uso correcto: !setapodo @usuario NuevoApodo" })
  }

  const target = mentioned[0]
  const newNick = args.slice(1).join(" ")

  if (!economy[target] || economy[target].rank !== "Administrador") {
    return await sock.sendMessage(from, { text: "⚠️ Ese usuario no es administrador." })
  }

  economy[target].adminNickname = newNick
  saveEconomy()

  await sock.sendMessage(from, { text: `✅ Se cambió el apodo de administrador:\n👉 ${newNick}` })
}

// 💬 Comando de IA con Groq
if (text.toLowerCase().startsWith("!ia ") || text.toLowerCase() === "!ia") {
    const pregunta = text.slice(4).trim()

    if (!pregunta) {
        await sock.sendMessage(from, { text: "❓ Escribe tu pregunta después de !ia\nEj: *!ia ¿Quién es Springtrap?*" })
        return
    }

    // 🏷️ Respuesta fija: "¿Qué significa FELPS?" (no pasa por la IA)
    const preguntaNormalizada = pregunta
        .toLowerCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // quita tildes
        .replace(/[¿?]/g, "")
        .trim()

    if (/^(que |cual es el |cual el )?significad?o? (de )?felps$|^que es felps$/.test(preguntaNormalizada)) {
        await sock.sendMessage(from, {
            text: "🤖 *FELPS* significa: *Friendly, Exceptional and Logistical Protocol System*"
        }, { quoted: msg })
        return
    }

    if (!GROQ_API_KEY) {
        await sock.sendMessage(from, { text: "⚠️ El comando de IA no está configurado (falta la API key de Groq)." })
        return
    }

    // ⏱️ Cooldown por usuario
    const ahora = Date.now()
    const ultimoUso = iaCooldowns[sender] || 0
    if (ahora - ultimoUso < IA_COOLDOWN_MS) {
        const restante = Math.ceil((IA_COOLDOWN_MS - (ahora - ultimoUso)) / 1000)
        await sock.sendMessage(from, { text: `⏳ Espera ${restante}s antes de volver a usar !ia` })
        return
    }
    iaCooldowns[sender] = ahora

    try {
        await sock.sendPresenceUpdate("composing", from) // 👀 muestra "escribiendo..."
        const respuesta = await askGroq(pregunta)
        await sock.sendMessage(from, { text: `🤖 ${respuesta}` }, { quoted: msg })
    } catch (err) {
        console.error("Error Groq:", err)
        await sock.sendMessage(from, { text: "⚠️ Ocurrió un error al contactar a la IA. Intenta de nuevo en un momento." })
    }
    return
}

// 📋 Comando !resumen - Resume los mensajes recientes del grupo con IA
if (text.toLowerCase() === "!resumen" || text.toLowerCase().startsWith("!resumen ")) {
    if (!isGroup) {
        await sock.sendMessage(from, { text: "❌ Este comando solo funciona en grupos." })
        return
    }

    if (!GROQ_API_KEY) {
        await sock.sendMessage(from, { text: "⚠️ El comando de IA no está configurado (falta la API key de Groq)." })
        return
    }

    // ⏱️ Cooldown por grupo (evita que varios usuarios lo disparen seguido)
    const ahoraResumen = Date.now()
    const ultimoResumen = resumenCooldowns[from] || 0
    if (ahoraResumen - ultimoResumen < RESUMEN_COOLDOWN_MS) {
        const restante = Math.ceil((RESUMEN_COOLDOWN_MS - (ahoraResumen - ultimoResumen)) / 1000)
        await sock.sendMessage(from, { text: `⏳ Ya se generó un resumen recientemente. Espera ${restante}s.` })
        return
    }

    // 📌 Cantidad opcional: !resumen 50  (por defecto usa todo el historial guardado, máx GROUP_HISTORY_MAX)
    const argCantidad = parseInt(text.split(" ")[1])
    const cantidad = Number.isInteger(argCantidad) && argCantidad > 0
        ? Math.min(argCantidad, GROUP_HISTORY_MAX)
        : GROUP_HISTORY_MAX

    const historialGuardado = groupHistory[from]?.length || 0
    if (historialGuardado === 0) {
        await sock.sendMessage(from, { text: "📭 Todavía no tengo mensajes guardados de este grupo para resumir.\n(Solo guardo mensajes desde que el bot se conectó, no historial viejo)." })
        return
    }

    resumenCooldowns[from] = ahoraResumen

    try {
        await sock.sendPresenceUpdate("composing", from)
        const resumen = await resumirGrupo(from, cantidad)
        await sock.sendMessage(from, {
            text: `📋 *Resumen de los últimos ${Math.min(cantidad, historialGuardado)} mensajes:*\n\n${resumen}`
        })
    } catch (err) {
        console.error("Error resumiendo grupo:", err)
        await sock.sendMessage(from, { text: "⚠️ Ocurrió un error al generar el resumen. Intenta de nuevo en un momento." })
    }
    return
}


// 🎮 Robo de batería (instantáneo, sin estado)
if (text.toLowerCase() === "!robobateria") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🎈 Balloon Boy")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🎈 Balloon Boy." })
    }

    const resultado = Math.random() < 0.5 // 50% prob
    if (resultado) {
        user.fazcoins += 5
        await addXP(sender, 10, sock, from)
        saveEconomy()
        await sock.sendMessage(from, { text: "🔋 ¡Lograste robar una batería! Ganaste *5 Fazcoins* y *10 XP* ⭐" })
    } else {
        await sock.sendMessage(from, { text: "❌ Fallaste en robar la batería, intenta de nuevo más tarde." })
    }
}

// 🎮 Escondite con Balloon Boy
if (text.toLowerCase() === "!escondite") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🎈 Balloon Boy")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🎈 Balloon Boy." })
    }

    if (esconditeGames[sender]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya tienes un escondite activo. Usa *!buscar <lugar>* para jugar." })
    }

    const lugares = ["cortinas", "ventilación", "baúl"]
    const lugar = lugares[Math.floor(Math.random() * lugares.length)]

    esconditeGames[sender] = { lugar }
    await sock.sendMessage(from, { text: "🙈 Balloon Boy se escondió...\nUsa *!buscar cortinas*, *!buscar ventilación* o *!buscar baúl*." })
}

if (text.toLowerCase().startsWith("!buscar")) {
    const game = esconditeGames[sender]
    if (!game) {
        return await sock.sendMessage(from, { text: "❌ No estás jugando al escondite. Usa *!escondite* para empezar." })
    }

    const args = text.split(" ")
    const eleccion = args[1]

    if (!eleccion) {
        return await sock.sendMessage(from, { text: "⚠️ Debes elegir un lugar: *cortinas*, *ventilación* o *baúl*." })
    }

    if (eleccion.toLowerCase() === game.lugar) {
        ensureUser(sender)
        economy[sender].fazcoins += 8
        await addXP(sender, 15, sock, from)
        saveEconomy()
        await sock.sendMessage(from, { text: `✅ Encontraste a Balloon Boy en las *${game.lugar}*! Ganaste *8 Fazcoins* y *15 XP* ⭐` })
    } else {
        await sock.sendMessage(from, { text: `❌ Revisaste en *${eleccion}* pero Balloon Boy no estaba ahí.` })
    }

    delete esconditeGames[sender]
}

// 🎮 Eco de risas
if (text.toLowerCase() === "!eco") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🎈 Balloon Boy")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🎈 Balloon Boy." })
    }

    if (ecoGames[sender]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya tienes un juego de eco en curso." })
    }

    const frases = [
        "Hi-hi-hi!",
        "Catch me!",
        "You can’t hide!",
        "Gotcha!"
    ]
    const frase = frases[Math.floor(Math.random() * frases.length)]

    ecoGames[sender] = { frase }
    await sock.sendMessage(from, { text: `🔊 Balloon Boy dice: *${frase}*\nRepite la frase usando *!decir <frase>* exactamente igual.` })
}

if (text.toLowerCase().startsWith("!decir")) {
    const game = ecoGames[sender]
    if (!game) {
        return await sock.sendMessage(from, { text: "❌ No estás jugando al eco. Usa *!eco* para empezar." })
    }

    const fraseDicha = text.slice(7) // todo lo que sigue después de "!decir "

    if (fraseDicha === game.frase) {
        ensureUser(sender)
        economy[sender].fazcoins += 7
        await addXP(sender, 12, sock, from)
        saveEconomy()
        await sock.sendMessage(from, { text: `✅ Repetiste bien el eco de Balloon Boy.\nGanaste *7 Fazcoins* y *12 XP* ⭐` })
    } else {
        await sock.sendMessage(from, { text: "❌ Fallaste en repetir el eco correctamente." })
    }

    delete ecoGames[sender]
}

if (text.toLowerCase() === "!risascoop") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🎈 Balloon Boy")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🎈 Balloon Boy." })
    }

    if (risasCoopGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay un juego de risas colectivas en curso. Usa *!reir* para participar." })
    }

    risasCoopGames[from] = { jugadores: new Set(), contador: 0 }
    await sock.sendMessage(from, { text: "😂 Juego de *Risas Colectivas* iniciado.\nTodos deben escribir *!reir* al menos 3 veces en total (entre todos) para ganar la recompensa." })
}

if (text.toLowerCase() === "!reir") {
    const game = risasCoopGames[from]
    if (!game) return

    game.jugadores.add(sender)
    game.contador++

    if (game.contador >= 3) {
        for (const player of game.jugadores) {
            ensureUser(player)
            economy[player].fazcoins += 5
            await addXP(player, 8, sock, from)
        }
        saveEconomy()
        await sock.sendMessage(from, { text: `✅ ¡Todos rieron juntos! Los jugadores recibieron *5 Fazcoins* y *8 XP* ⭐` })
        delete risasCoopGames[from]
    } else {
        await sock.sendMessage(from, { text: `😂 Van ${game.contador}/3 risas acumuladas.` })
    }
}

// 🎮 Inflar globos
if (text.toLowerCase() === "!globoscoop") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🎈 Balloon Boy")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🎈 Balloon Boy." })
    }

    if (globosCoopGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay un juego de globos en curso. Usa *!inflar* para participar." })
    }

    globosCoopGames[from] = { jugadores: new Set(), inflados: 0 }
    await sock.sendMessage(from, { text: "🎈 Juego de *Globos Cooperativos* iniciado.\nTodos deben usar *!inflar* hasta llegar a 5 globos." })
}

if (text.toLowerCase() === "!inflar") {
    const game = globosCoopGames[from]
    if (!game) return

    game.jugadores.add(sender)
    game.inflados++

    if (game.inflados >= 5) {
        for (const player of game.jugadores) {
            ensureUser(player)
            economy[player].fazcoins += 6
            await addXP(player, 10, sock, from)
        }
        saveEconomy()
        await sock.sendMessage(from, { text: `🎈 ¡Los globos se inflaron todos! Cada jugador recibió *6 Fazcoins* y *10 XP* ⭐` })
        delete globosCoopGames[from]
    } else {
        await sock.sendMessage(from, { text: `🎈 Han inflado ${game.inflados}/5 globos.` })
    }
}

// 🎮 Linterna compartida
if (text.toLowerCase() === "!linternacoop") {
    ensureUser(sender)
    const user = economy[sender]

    if (!hasAccessToGame(user, "🎈 Balloon Boy")) {
        return await sock.sendMessage(from, { text: "❌ Este minijuego es exclusivo para el rango 🎈 Balloon Boy." })
    }

    if (linternaCoopGames[from]) {
        return await sock.sendMessage(from, { text: "⚠️ Ya hay un juego de linterna en curso. Usa *!iluminar* para aportar energía." })
    }

    linternaCoopGames[from] = { jugadores: new Set(), energia: 0 }
    await sock.sendMessage(from, { text: "🔦 Juego de *Linterna Compartida* iniciado.\nLos jugadores deben usar *!iluminar* hasta acumular 4 energías." })
}

if (text.toLowerCase() === "!iluminar") {
    const game = linternaCoopGames[from]
    if (!game) return

    game.jugadores.add(sender)
    game.energia++

    if (game.energia >= 4) {
        for (const player of game.jugadores) {
            ensureUser(player)
            economy[player].fazcoins += 7
            await addXP(player, 12, sock, from)
        }
        saveEconomy()
        await sock.sendMessage(from, { text: `🔦 ¡Encendieron la linterna juntos! Cada jugador ganó *7 Fazcoins* y *12 XP* ⭐` })
        delete linternaCoopGames[from]
    } else {
        await sock.sendMessage(from, { text: `🔋 Energía acumulada: ${game.energia}/4.` })
    }
}

// 👑 Quitar rol a un usuario
if (text.toLowerCase().startsWith("!quitarrol")) {
    if (!isOwner(sender)) {
        return await sock.sendMessage(from, { text: "❌ No tienes permiso para usar este comando." })
    }

    const mentionedJid = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0]
    const args = text.split(" ")

    if (!mentionedJid || !args[2]) {
        return await sock.sendMessage(from, { 
            text: "⚠️ Uso correcto:\n👉 *!quitarrol @usuario !1 <rol>* (elimina un rol)\n👉 *!quitarrol @usuario !2* (elimina todos los roles)" 
        })
    }

    ensureUser(mentionedJid)

    if (!economy[mentionedJid].roles) {
        economy[mentionedJid].roles = []
    }

    // 👉 Opción !1: eliminar un rol específico
    if (args[2] === "!1") {
        const rol = args.slice(3).join(" ")
        if (!rol) {
            return await sock.sendMessage(from, { text: "⚠️ Debes especificar el rol a eliminar.\n👉 Ejemplo: *!quitarrol @usuario !1 Beta-Tester*" })
        }

        if (!economy[mentionedJid].roles.includes(rol)) {
            return await sock.sendMessage(from, { text: `❌ El usuario no tiene el rol *${rol}*.` })
        }

        economy[mentionedJid].roles = economy[mentionedJid].roles.filter(r => r !== rol)
        saveEconomy()

        await sock.sendMessage(from, { 
            text: `✅ Se eliminó el rol *${rol}* de @${mentionedJid.split("@")[0]}.\n📋 Roles actuales:\n${economy[mentionedJid].roles.length > 0 ? economy[mentionedJid].roles.map(r => "- " + r).join("\n") : "Ninguno"}`, 
            mentions: [mentionedJid] 
        })
    }

    // 👉 Opción !2: eliminar todos los roles
    else if (args[2] === "!2") {
        economy[mentionedJid].roles = []
        saveEconomy()

        await sock.sendMessage(from, { 
            text: `✅ Se eliminaron todos los roles de @${mentionedJid.split("@")[0]}.`, 
            mentions: [mentionedJid] 
        })
    }

    else {
        return await sock.sendMessage(from, { text: "❌ Opción inválida. Usa *!1* para un rol o *!2* para todos." })
    }
}



// 👑 Asignar rol a un usuario
if (text.toLowerCase().startsWith("!setrol")) {
    if (!isOwner(sender)) {
        return await sock.sendMessage(from, { text: "❌ No tienes permiso para usar este comando." })
    }

    const mentionedJid = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0]
    const args = text.split(" ")
    const rol = args.slice(2).join(" ") // después del @usuario

    if (!mentionedJid || !rol) {
        return await sock.sendMessage(from, { text: "⚠️ Uso correcto:\n👉 *!setrol @usuario <rol>*" })
    }

    ensureUser(mentionedJid)

    if (!economy[mentionedJid].roles) {
        economy[mentionedJid].roles = [] // inicializamos si no existe
    }

    // Evitar duplicados exactos
    if (!economy[mentionedJid].roles.includes(rol)) {
        economy[mentionedJid].roles.push(rol)
        saveEconomy()
    }

    await sock.sendMessage(from, { 
        text: `✅ Se agregó el rol *${rol}* a @${mentionedJid.split("@")[0]}.\n📋 Roles actuales:\n${economy[mentionedJid].roles.map(r => "- " + r).join("\n")}`, 
        mentions: [mentionedJid] 
    })
}



// 💰 PERFIL
if (text.toLowerCase() === "!perfil") {
    ensureUser(sender)
    const name = getName(sender, msg)
    const user = economy[sender]
    const avatarUrl = await resolveAvatarUrl(sock, sender)

    const xpRequired = getXPRequired(user.level)

    let caption = `👤 Perfil de *${name}*\n`
    caption += `💰 Fazcoins: ${user.fazcoins}\n`
    caption += `⭐ Nivel: ${user.level}\n`

    if (user.rank === "Administrador") {
        // 👑 Mostrar rango especial de administrador
        caption += `🎭 Rango: Admin: ${user.adminNickname || "Sin apodo"}\n`
    } else {
        // 🎭 Mostrar rango normal
        caption += `🎭 Rango: ${getRank(user.level)}\n`
        caption += `📊 XP: ${user.xp}/${xpRequired}\n`
    }

    // 🏷️ Rol en la comunidad (solo si existe)
   // dentro del bloque !perfil
if (user.roles && user.roles.length > 0) {
    caption += `\n🏷️ *Roles en la comunidad:*\n${user.roles.map(r => "- " + r).join("\n")}\n`
}


    caption += "\n"

    // 🎒 Inventario de rangos
    if (user.inventory && user.inventory.length > 0) {
        caption += `🎒 *Inventario:*\n${user.inventory.map(r => `- ${r}`).join("\n")}`
    } else {
        caption += "🛍️ Helpy abrió una nueva tienda...\nUsa *!tienda* para ver los artículos."
    }

    await sendImageSafe(sock, from, avatarUrl, caption)
}




// 📌 Asignar Administrador con apodo
if (text.toLowerCase().startsWith("!setadmin ")) {
  if (!isOwner(sender)) {
    return await sock.sendMessage(from, { text: "❌ No tienes permiso..." })
}

    const args = text.split(" ")
    // Requiere: !setadmin @usuario Apodo
    if (args.length < 3) {
        return await sock.sendMessage(from, { text: "⚠️ Uso correcto:\n👉 *!setadmin @usuario Apodo*" })
    }

    const target = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0]
    const nickname = args.slice(2).join(" ")

    if (!target) {
        return await sock.sendMessage(from, { text: "⚠️ Debes mencionar al usuario que será admin." })
    }

    ensureUser(target)
    economy[target].rank = "Administrador"
    economy[target].adminNickname = nickname
    saveEconomy()

    await sock.sendMessage(from, { 
        text: `✅ @${target.split("@")[0]} ahora es *Administrador* con apodo: ${nickname}`, 
        mentions: [target] 
    })
}

// Comando !verrol [@usuario] - Muestra los roles de alguien
if (text.toLowerCase().startsWith("!tuverrola")) {
    ensureUser(sender) // Asegura que el que pregunta exista

    let target = sender // Por defecto, se ve a sí mismo

    // Si menciona a alguien, usa ese JID
    const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid
    if (mentioned && mentioned.length > 0) {
        target = mentioned[0]
        ensureUser(target) // Asegura que el objetivo exista en economy
    }

    const user = economy[target]
    const targetName = getName(target, msg) || target.split("@")[0]

    // Si no tiene roles
    if (!user.roles || user.roles.length === 0) {
        await sock.sendMessage(from, { 
            text: `👤 *${targetName}* no tiene roles especiales asignados.\n\nUsa *!setrol @usuario <rol>* para asignar uno (solo dueños).` 
        })
        return
    }

    // Si tiene roles, los lista bonito
    let rolList = `🏷️ *Roles de ${targetName}:*\n\n`
    user.roles.forEach((rol, index) => {
        rolList += `${index + 1}. ${rol}\n`
    })

    rolList += `\nTotal: ${user.roles.length} rol(es)`

    await sock.sendMessage(from, { text: rolList })

    return
}

// Comando !noregistrados o !pendientes (solo admins o dueños)
if (text.toLowerCase() === "!noregistrados" || text.toLowerCase() === "!pendientes") {
    if (!isGroup) {
        return await sock.sendMessage(from, { text: "❌ Este comando solo funciona en grupos." })
    }

    if (!isAdmin && !isOwner(sender)) {
        return await sock.sendMessage(from, { text: "❌ Solo administradores o dueños pueden usar este comando." })
    }

    try {
        const groupMetadata = await sock.groupMetadata(from)
        const participants = groupMetadata.participants.map(p => p.id)

        // Filtrar los que NO están registrados
        const noRegistrados = participants.filter(jid => !users[jid])

        if (noRegistrados.length === 0) {
            await sock.sendMessage(from, { text: "🎉 ¡Todos los miembros del grupo ya están registrados! 🏆" })
            return
        }

        // Lista bonita con número (sin nombre, para evitar errores)
        let lista = "📋 *Miembros que aún no se han registrado:*\n\n"
        for (const jid of noRegistrados) {
            const numero = jid.split("@")[0]
            lista += `• @${numero}\n`
        }

        lista += `\nTotal pendientes: ${noRegistrados.length}\n¡Invítalos a usar *!registrar*! 🚀`

        await sock.sendMessage(from, {
            text: lista,
            mentions: noRegistrados
        })

    } catch (err) {
        console.log("Error en !noregistrados:", err)
        await sock.sendMessage(from, { text: "⚠️ Error al obtener la lista del grupo. Intenta de nuevo." })
    }

    return
}
// 📌 Quitar Administrador
if (text.toLowerCase().startsWith("!removeadmin")) {
   if (!isOwner(sender)) {
    return await sock.sendMessage(from, { text: "❌ No tienes permiso..." })
}

    const target = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0]
    if (!target) {
        return await sock.sendMessage(from, { text: "⚠️ Debes mencionar al usuario que quieres remover." })
    }

    ensureUser(target)
    delete economy[target].rank
    delete economy[target].adminNickname
    saveEconomy()

    await sock.sendMessage(from, { 
        text: `✅ @${target.split("@")[0]} ya no es Administrador.`, 
        mentions: [target] 
    })
}

// 📌 Cambiar apodo de un Administrador
if (text.toLowerCase().startsWith("!setapodo ")) {
  if (!isOwner(sender)) {
    return await sock.sendMessage(from, { text: "❌ No tienes permiso..." })
}

    const args = text.split(" ")
    if (args.length < 3) {
        return await sock.sendMessage(from, { text: "⚠️ Uso correcto:\n👉 *!setapodo @usuario NuevoApodo*" })
    }

    const target = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0]
    const nickname = args.slice(2).join(" ")

    if (!target) {
        return await sock.sendMessage(from, { text: "⚠️ Debes mencionar al usuario cuyo apodo quieres cambiar." })
    }

    ensureUser(target)
    if (economy[target].rank !== "Administrador") {
        return await sock.sendMessage(from, { text: "❌ Ese usuario no es Administrador." })
    }

    economy[target].adminNickname = nickname
    saveEconomy()

    await sock.sendMessage(from, { 
        text: `✏️ El apodo de @${target.split("@")[0]} ahora es: ${nickname}`, 
        mentions: [target] 
    })
}


        // 💰 TOP
        if (text.toLowerCase() === "!top") {
            if (Object.keys(economy).length === 0) {
                return await sock.sendMessage(from, { text: "📉 No hay jugadores en la economía todavía." })
            }

            const rankingEntries = Object.entries(economy)
                .sort((a, b) => b[1].fazcoins - a[1].fazcoins)
                .slice(0, 5)

            let rankingMsg = "🏆 *TOP 5 Jugadores* 🏆\n\n"
            for (let i = 0; i < rankingEntries.length; i++) {
                const [jid, data] = rankingEntries[i]
                const name = getName(jid, msg)
                rankingMsg += `#${i+1} 👤 ${name}\n💰 Fazcoins: ${data.fazcoins}\n\n`
            }

            await sock.sendMessage(from, { text: rankingMsg.trim() })
        }

        // 🎵 Descargar AUDIO (MP3)
        if (text.startsWith("!ytaudio")) {
            const query = text.replace("!ytaudio", "").trim()
            if (!query) return sock.sendMessage(from, { text: "❌ Ingresa un nombre o link de YouTube." })

            const url = await getYoutubeUrl(query)
            if (!url) return sock.sendMessage(from, { text: "❌ No encontré resultados." })

            const info = await ytdl.getInfo(url)
            const format = ytdl.chooseFormat(info.formats, { filter: "audioonly" })

            await sock.sendMessage(from, { 
                audio: { url: format.url }, 
                mimetype: "audio/mp4", 
                fileName: `${info.videoDetails.title}.mp3` 
            })
        }

        // 🎥 Descargar VIDEO (MP4)
        if (text.startsWith("!ytvideo")) {
            const query = text.replace("!ytvideo", "").trim()
            if (!query) return sock.sendMessage(from, { text: "❌ Ingresa un nombre o link de YouTube." })

            const url = await getYoutubeUrl(query)
            if (!url) return sock.sendMessage(from, { text: "❌ No encontré resultados." })

            const info = await ytdl.getInfo(url)
            const format = ytdl.chooseFormat(info.formats, { quality: "18" })

            await sock.sendMessage(from, { 
                video: { url: format.url }, 
                caption: `${info.videoDetails.title}` 
            })
        }

    })
}

// ===================== 💻 Enviar mensajes desde la terminal =====================
function setupTerminalInput() {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })

    console.log(chalk.magenta("\n💻 Modo terminal activo: escribe un mensaje y presiona Enter para enviarlo."))
    console.log(chalk.magenta("   Comandos: /to <jid> | /jid | /grupos (listar grupos con su JID)\n"))

    rl.on("line", async (linea) => {
        const input = linea.trim()
        if (!input) return

        // /to <jid> → fija un destino manual (ej: /to 5219991234567@s.whatsapp.net)
        if (input.startsWith("/to ")) {
            terminalTargetJid = input.slice(4).trim()
            console.log(chalk.green(`✅ Destino fijado en: ${terminalTargetJid}`))
            return
        }

        // /jid → muestra a quién le estás escribiendo actualmente
        if (input === "/jid") {
            const destinoActual = terminalTargetJid || lastJid || "(ninguno todavía)"
            console.log(chalk.cyan(`📌 Destino actual: ${destinoActual}`))
            return
        }

        // /grupos → lista todos los grupos donde está el bot, con su nombre y JID
        if (input === "/grupos") {
            if (!activeSocket) {
                console.log(chalk.red("⚠️ El bot no está conectado todavía."))
                return
            }
            try {
                const grupos = await activeSocket.groupFetchAllParticipating()
                const lista = Object.values(grupos)
                if (lista.length === 0) {
                    console.log(chalk.yellow("📭 El bot no está en ningún grupo todavía."))
                    return
                }
                console.log(chalk.cyan(`\n📋 Grupos donde está el bot (${lista.length}):\n`))
                lista.forEach((g, i) => {
                    console.log(chalk.white(`${i + 1}. ${g.subject}`))
                    console.log(chalk.gray(`   ${g.id}\n`))
                })
                console.log(chalk.magenta("👉 Usa /to <jid> con el JID que quieras (ej: /to 12036xxxxxxxxx@g.us)\n"))
            } catch (err) {
                console.log(chalk.red("❌ Error al obtener los grupos:"), err.message)
            }
            return
        }

        const destino = terminalTargetJid || lastJid
        if (!destino) {
            console.log(chalk.red("⚠️ Todavía no hay ningún chat activo. Usa /grupos para ver los grupos disponibles, o /to <jid> para elegir uno manualmente."))
            return
        }

        if (!activeSocket) {
            console.log(chalk.red("⚠️ El bot no está conectado todavía."))
            return
        }

        try {
            await activeSocket.sendMessage(destino, { text: input })
            console.log(chalk.green(`✅ Enviado a ${destino}`))
        } catch (err) {
            console.log(chalk.red("❌ Error al enviar el mensaje:"), err.message)
        }
    })
}
// ====================================================================================

const necesitaQR = !fs.existsSync("auth_info/creds.json")
if (necesitaQR) {
    console.log(chalk.cyan("Primera conexión: se mostrará un QR para vincular WhatsApp.\n"))
    startBot()
} else {
    await mostrarIntro()
    startBot()
}

setupTerminalInput()