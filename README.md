# 🧠 NeuroLog - Diario de Memoria & Gimnasio Mental / Memory Journal & Mental Gym

> **[English version below](#english-version)**

Una aplicación web progresiva (PWA) diseñada para estimular la memoria episódica mediante ejercicios cognitivos intercalados y reflexión diaria. Construida con **Vanilla JavaScript** moderno, enfocada en velocidad, privacidad y funcionamiento **offline-first**.

**🌐 Web App:** [https://diario-mente.vercel.app/](https://diario-mente.vercel.app/)

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Status](https://img.shields.io/badge/status-Active-green.svg)
![Tech](https://img.shields.io/badge/stack-VanillaJS%20%7C%20Tailwind%20%7C%20Vite-orange.svg)

---

## 📋 Descripción

**NeuroLog** no es solo un diario. Es una herramienta de **neuroeducación** que te guía paso a paso en una sesión diaria breve para reconstruir tus recuerdos con detalle y fortalecer la atención.

A diferencia de aplicaciones pesadas, NeuroLog aprovecha las capacidades nativas del navegador (WebAssembly, Cache API, Web Crypto y WebAuthn) para ofrecer una experiencia fluida, sin servidores propios y totalmente responsiva en móvil y escritorio.

### 🎯 Objetivo del Proyecto
Ayudar a combatir el "piloto automático" diario. Reconstruir los eventos del día (o del día anterior) en orden cronológico, inverso y espacial fortalece el enfoque y la recuperación consciente de recuerdos.

---

## 🚀 Características Principales

*   **Dos Modos de Sesión:**
    *   ☀️ **Matutina:** Activación cognitiva recordando el día de ayer (recuperación diferida).
    *   🌙 **Nocturna:** Consolidación de memoria repasando el día actual antes de dormir (incluye sesiones en orden inverso e intención para mañana).
*   **📱 En la App o ✍️ En Papel:** Un selector unificado permite escribir directamente en la app o usar el modo papel como guía visual con temporizadores y campanada suave para tu libreta física. Ambas modalidades comparten las mismas preguntas y retos.
*   **🧩 Dinámicas Cognitivas Intercaladas:**
    *   Activación inicial con conteos regresivos rotativos (−3, −7 y alternado −3 / −7) y otros retos rápidos.
    *   Memorización adaptativa de objetos con **recuerdo libre previo**, cuadrícula con distractores semánticos y **bono de orden** (primero / último).
    *   Anclas sensoriales, botón **Profundiza**, registro de estado de ánimo y métrica de riqueza del recuerdo.
    *   **Cápsula del tiempo** y **Resumen semanal** con racha, promedios y anécdota destacada.
*   **🎙️ Dictado por Voz Offline (TinyASR):**
    *   Motor principal offline basado en **[Telegram TinyASR](https://github.com/dkaraush/tinyasr)** (Apache 2.0, WebAssembly de un solo hilo, sin necesidad de cabeceras COOP/COEP).
    *   Paquetes independientes descargables bajo demanda y cacheados en el navegador:
        *   **Español (~35 MB):** `en-es-it-pt.tzf.gz`
        *   **English (~36 MB):** `en-ru-uk.tzf.gz`
    *   Incluye **Silero VAD** (`silero_vad.onnx.gz`) para detección de voz y **TinyPar** (`tinypar.tpar.gz`) para separar párrafos largos automáticamente.
    *   Conserva también el **dictado nativo del dispositivo** (`SpeechRecognition`) como alternativa rápida.
*   **🔐 Privacidad y Bloqueo Local (Opcional):**
    *   Todo vive en tu dispositivo o en tu Google Drive personal. Sin bases de datos externas.
    *   Bloqueo opcional con **PIN de 4 dígitos** (hash SHA-256 con sal vía Web Crypto), soporte de **huella/biometría** local (WebAuthn) y autobloqueo al volver de segundo plano.
*   **💾 Respaldo Dual (JSON y Markdown):**
    *   **Respaldo técnico (JSON v2):** Incluye entradas completas, preguntas formuladas y metadatos para reimportar o sincronizar sin pérdidas.
    *   **Exportar diario (.md):** Formato legible en cualquier editor, con cabecera YAML para conservar los datos técnicos y permitir su reimportación.
*   **☁️ Sincronización con Google Drive:** Integración directa con Google Drive API v3 (OAuth en el cliente, sin servidores intermediarios).
*   **🌐 Bilingüe y Guía Animada:** Interfaz completa en **Español e Inglés** con selector rápido y guía interactiva de 7 diapositivas (pausable).
*   **🎨 Tema Claro / Oscuro y PWA:** Diseño adaptado a móvil (`100dvh`), barra de navegación inferior sincronizada con el tema en Android y uso completo sin internet.

---

## 📱 Guía de Instalación (PWA)

Puedes instalar NeuroLog en tu teléfono para usarlo como una aplicación nativa, incluso sin conexión.

1.  **Abre el menú del navegador:** Entra a [https://diario-mente.vercel.app/](https://diario-mente.vercel.app/) en Chrome y toca el menú (⋮), luego selecciona **"Instalar y crear acceso directo"**.
2.  **Elige instalar la app:** En el panel inferior, pulsa **"Instalar"** (en lugar de crear solo un acceso directo).
3.  **Confirma la instalación:** Pulsa **"Instalar"** en el diálogo de confirmación para añadir NeuroLog a tu pantalla de inicio.

| Paso 1 | Paso 2 | Paso 3 |
| :---: | :---: | :---: |
| ![Menú del navegador](public/navegador.jpg) | ![Opción Instalar](public/opcion.jpg) | ![Confirmar instalación](public/instalado.jpg) |

---

## 🛠️ Tecnologías Utilizadas

*   **Core:** HTML5, CSS3, **Vanilla JavaScript (ES Modules)**.
*   **Estilos:** [Tailwind CSS](https://tailwindcss.com/).
*   **Build Tool:** [Vite](https://vitejs.dev/).
*   **Iconos:** [Lucide Icons](https://lucide.dev/).
*   **Voz Offline:** [TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) (Zipformer INT4 en WASM) + Silero VAD + TinyPar + Web Audio `AudioWorklet`.
*   **Seguridad Local:** Web Crypto API (`SHA-256`) y WebAuthn.
*   **PWA & Sync:** Service Worker, Cache API y Google Drive API v3.

---

## 🔮 Roadmap

*   [x] Lógica base y almacenamiento local.
*   [x] Integración con Google Drive.
*   [x] **PWA (Progressive Web App):** Instalable y funcional offline.
*   [x] **Selección de Idioma:** Español e Inglés dentro de la app.
*   [x] **Respaldo Dual:** JSON técnico v2 + Markdown (`.md`) legible y reimportable.
*   [x] **Dinámicas Cognitivas Avanzadas:** Activación rotativa (−3/−7), recuerdo libre, bono de orden, anclas sensoriales, cápsula del tiempo y resumen semanal.
*   [x] **Dictado Offline Ligero:** Telegram TinyASR (ES/EN) + Silero VAD + TinyPar.
*   [x] **Bloqueo Local Opcional:** PIN de 4 dígitos y biometría (huella/rostro).
*   [ ] **Gamificación:** Sistema de niveles y medallas avanzado.

---

## ❤️ Apoya el Proyecto

[![Invítame un café en Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/brauliofv)

---

<a name="english-version"></a>

# 🧠 NeuroLog - Memory Journal & Mental Gym

A Progressive Web App (PWA) designed to stimulate episodic memory through interleaved cognitive exercises and daily reflection. Built with modern **Vanilla JavaScript** for speed, privacy, and **offline-first** reliability.

**🌐 Web App:** [https://diario-mente.vercel.app/](https://diario-mente.vercel.app/)

---

## 📋 Description

**NeuroLog** is more than a journal. It is a **neuroeducation** tool that guides you through a focused daily session to reconstruct your memories in detail and sharpen attention.

Instead of heavy frameworks, NeuroLog uses native browser capabilities (WebAssembly, Cache API, Web Crypto, and WebAuthn) for a smooth, serverless, responsive experience on mobile and desktop.

### 🎯 Project Goal
To help break daily "autopilot." Reconstructing events from today (or yesterday) in chronological, reverse, and spatial order strengthens focus and intentional memory recall.

---

## 🚀 Main Features

*   **Two Session Modes:**
    *   ☀️ **Morning:** Cognitive warm-up by recalling yesterday (delayed recall).
    *   🌙 **Evening:** Memory consolidation by reviewing today before sleep (includes reverse-order sessions and tomorrow's intention).
*   **📱 In the App or ✍️ On Paper:** A unified selector lets you type directly in the app or use Paper mode as a distraction-free guide with timers and a gentle chime for your physical notebook. Both modes share the same questions and challenges.
*   **🧩 Interleaved Cognitive Exercises:**
    *   Warm-up activation with rotating countdowns (−3, −7, and alternating −3 / −7) plus other quick drills.
    *   Adaptive object memorization with **free recall first**, a grid with semantic distractors, and an **order bonus** (first / last).
    *   Sensory anchors, **Go deeper** prompts, mood tracking, and memory richness feedback.
    *   **Time capsule** and **Weekly review** with streak, averages, and highlight anecdote.
*   **🎙️ Offline Voice Dictation (TinyASR):**
    *   Primary offline engine powered by **[Telegram TinyASR](https://github.com/dkaraush/tinyasr)** (Apache 2.0, single-threaded WebAssembly — no COOP/COEP headers required).
    *   Independent on-demand language packs cached locally in the browser:
        *   **Español (~35 MB):** `en-es-it-pt.tzf.gz`
        *   **English (~36 MB):** `en-ru-uk.tzf.gz`
    *   Bundled with **Silero VAD** (`silero_vad.onnx.gz`) for voice activity detection and **TinyPar** (`tinypar.tpar.gz`) for automatic paragraph breaks.
    *   Also keeps **device native `SpeechRecognition`** as an optional alternative.
*   **🔐 Total Privacy & Optional Local Lock:**
    *   Data lives strictly on your device or in your personal Google Drive. No external databases.
    *   Optional lock with a **4-digit PIN** (salted SHA-256 via Web Crypto), local **fingerprint/face biometrics** (WebAuthn), and background auto-lock.
*   **💾 Dual Backup (JSON & Markdown):**
    *   **Technical backup (JSON v2):** Stores entries, exact session prompts, and metadata for lossless re-import or sync.
    *   **Export journal (.md):** Human-readable Markdown with YAML frontmatter so it stays readable everywhere while remaining re-importable.
*   **☁️ Google Drive Sync:** Direct Google Drive API v3 integration (client-side OAuth, no intermediary backend).
*   **🌐 Bilingual & Animated Guide:** Full **Spanish & English** interface with quick toggle and a 7-slide pausable interactive guide.
*   **🎨 Light / Dark Theme & PWA:** Mobile-first `100dvh` layout, Android system navigation bar synced to theme, and full offline support.

---

## 📱 Installation Guide (PWA)

You can install NeuroLog on your phone to use it like a native app, even offline.

1.  **Open the browser menu:** Visit [https://diario-mente.vercel.app/](https://diario-mente.vercel.app/) in Chrome, tap the menu (⋮), and select **"Install and create shortcut"** (*"Instalar y crear acceso directo"*).
2.  **Choose Install:** In the bottom sheet, tap **"Install"** (rather than creating a browser shortcut).
3.  **Confirm installation:** Tap **"Install"** in the confirmation dialog to add NeuroLog to your home screen.

| Step 1 | Step 2 | Step 3 |
| :---: | :---: | :---: |
| ![Browser menu](public/navegador.jpg) | ![Install option](public/opcion.jpg) | ![Confirm install](public/instalado.jpg) |

---

## 🛠️ Technologies Used

*   **Core:** HTML5, CSS3, **Vanilla JavaScript (ES Modules)**.
*   **Styles:** [Tailwind CSS](https://tailwindcss.com/).
*   **Build Tool:** [Vite](https://vitejs.dev/).
*   **Icons:** [Lucide Icons](https://lucide.dev/).
*   **Offline Speech:** [TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) (Zipformer INT4 in WASM) + Silero VAD + TinyPar + Web Audio `AudioWorklet`.
*   **Local Security:** Web Crypto API (`SHA-256`) and WebAuthn.
*   **PWA & Sync:** Service Worker, Cache API, and Google Drive API v3.

---

## 🔮 Roadmap

*   [x] Base logic and local storage.
*   [x] Google Drive integration.
*   [x] **PWA (Progressive Web App):** Installable and offline functional.
*   [x] **Language Selection:** Spanish and English inside the app.
*   [x] **Dual Backup:** Technical JSON v2 + human-readable Markdown (`.md`) with re-import support.
*   [x] **Advanced Cognitive Dynamics:** Rotating warm-ups (−3/−7), free recall, order bonus, sensory anchors, time capsule, and weekly review.
*   [x] **Lightweight Offline Dictation:** Telegram TinyASR (ES/EN) + Silero VAD + TinyPar.
*   [x] **Optional Local Lock:** 4-digit PIN and biometrics (fingerprint/face).
*   [ ] **Gamification:** Advanced level and badge system.

---

## ❤️ Support the Project

[![Buy me a coffee on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/brauliofv)

---

## 📄 License

This project is under the MIT License - see the [LICENSE.md](LICENSE.md) file for details.

---
*Developed with 🧠 by [Braulio](https://github.com/brauliofv)*