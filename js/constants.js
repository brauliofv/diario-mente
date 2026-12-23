// js/constants.js
export const GOOGLE_CLIENT_ID = '530533358042-48sb9o9cj7ebqa7j7rj4lvsouka9gj3t.apps.googleusercontent.com';
export const GOOGLE_API_KEY = '';

export const AppStep = {
    LANG_SELECT: 'LANG_SELECT',
    ONBOARDING: 'ONBOARDING',
    WELCOME: 'WELCOME',
    COGNITIVE_ACTIVATION: 'COGNITIVE_ACTIVATION',
    MORNING_RECALL: 'MORNING_RECALL',
    MID_MORNING_RECALL: 'MID_MORNING_RECALL',
    MEMORY_ENCODING: 'MEMORY_ENCODING',
    AFTERNOON_RECALL: 'AFTERNOON_RECALL',
    MID_AFTERNOON_RECALL: 'MID_AFTERNOON_RECALL',
    SPATIAL_RECALL: 'SPATIAL_RECALL',
    ANECDOTE: 'ANECDOTE',
    MEMORY_RETRIEVAL: 'MEMORY_RETRIEVAL',
    ANALYSIS: 'ANALYSIS',
    COMPLETED: 'COMPLETED',
    HISTORY: 'HISTORY'
};

// Default chronological step sequence (can also run in reverse on EVENING sessions)
export const SESSION_STEPS = [
    { step: AppStep.COGNITIVE_ACTIVATION, field: null, icon: 'zap', duration: 30 },
    { step: AppStep.MORNING_RECALL, field: 'morning', icon: 'sun', duration: 120 },
    { step: AppStep.MID_MORNING_RECALL, field: 'midMorning', icon: 'coffee', duration: 120 },
    { step: AppStep.MEMORY_ENCODING, field: null, icon: 'eye', duration: 30 },
    { step: AppStep.AFTERNOON_RECALL, field: 'afternoon', icon: 'utensils', duration: 120 },
    { step: AppStep.MID_AFTERNOON_RECALL, field: 'midAfternoon', icon: 'cloud-sun', duration: 120 },
    { step: AppStep.SPATIAL_RECALL, field: 'spatial', icon: 'map-pin', duration: 120 },
    { step: AppStep.ANECDOTE, field: 'anecdote', icon: 'sparkles', duration: 120 },
    { step: AppStep.MEMORY_RETRIEVAL, field: null, icon: 'brain', duration: 0 }
];

export const REVERSE_SESSION_STEPS = [
    { step: AppStep.COGNITIVE_ACTIVATION, field: null, icon: 'zap', duration: 30 },
    { step: AppStep.ANECDOTE, field: 'anecdote', icon: 'sparkles', duration: 120 },
    { step: AppStep.MID_AFTERNOON_RECALL, field: 'midAfternoon', icon: 'cloud-sun', duration: 120 },
    { step: AppStep.MEMORY_ENCODING, field: null, icon: 'eye', duration: 30 },
    { step: AppStep.AFTERNOON_RECALL, field: 'afternoon', icon: 'utensils', duration: 120 },
    { step: AppStep.SPATIAL_RECALL, field: 'spatial', icon: 'map-pin', duration: 120 },
    { step: AppStep.MID_MORNING_RECALL, field: 'midMorning', icon: 'coffee', duration: 120 },
    { step: AppStep.MORNING_RECALL, field: 'morning', icon: 'sun', duration: 120 },
    { step: AppStep.MEMORY_RETRIEVAL, field: null, icon: 'brain', duration: 0 }
];

export const PROGRESS_MAP = {
    [AppStep.COGNITIVE_ACTIVATION]: 8,
    [AppStep.MORNING_RECALL]: 20,
    [AppStep.MID_MORNING_RECALL]: 32,
    [AppStep.MEMORY_ENCODING]: 44,
    [AppStep.AFTERNOON_RECALL]: 56,
    [AppStep.MID_AFTERNOON_RECALL]: 68,
    [AppStep.SPATIAL_RECALL]: 78,
    [AppStep.ANECDOTE]: 89,
    [AppStep.MEMORY_RETRIEVAL]: 100
};

// Tagged by semantic group so retrieval grids include harder semantic lures
export const MEMORY_ITEMS_POOL = [
    { id: '1', emoji: '🚲', group: 'travel', name: { es: 'Bicicleta', en: 'Bicycle' } },
    { id: '2', emoji: '🎸', group: 'music', name: { es: 'Guitarra', en: 'Guitar' } },
    { id: '3', emoji: '🌵', group: 'nature', name: { es: 'Cactus', en: 'Cactus' } },
    { id: '4', emoji: '🍕', group: 'food', name: { es: 'Pizza', en: 'Pizza' } },
    { id: '5', emoji: '🚀', group: 'travel', name: { es: 'Cohete', en: 'Rocket' } },
    { id: '6', emoji: '🎈', group: 'fun', name: { es: 'Globo', en: 'Balloon' } },
    { id: '7', emoji: '⏰', group: 'tools', name: { es: 'Reloj', en: 'Clock' } },
    { id: '8', emoji: '🔑', group: 'tools', name: { es: 'Llave', en: 'Key' } },
    { id: '9', emoji: '🍦', group: 'food', name: { es: 'Helado', en: 'Ice Cream' } },
    { id: '10', emoji: '📚', group: 'study', name: { es: 'Libros', en: 'Books' } },
    { id: '11', emoji: '🍎', group: 'food', name: { es: 'Manzana', en: 'Apple' } },
    { id: '12', emoji: '⚽', group: 'fun', name: { es: 'Balón', en: 'Ball' } },
    { id: '13', emoji: '🕶️', group: 'wear', name: { es: 'Gafas', en: 'Glasses' } },
    { id: '14', emoji: '🎧', group: 'music', name: { es: 'Auriculares', en: 'Headphones' } },
    { id: '15', emoji: '📷', group: 'tools', name: { es: 'Cámara', en: 'Camera' } },
    { id: '16', emoji: '🕯️', group: 'home', name: { es: 'Vela', en: 'Candle' } },
    { id: '17', emoji: '🔦', group: 'tools', name: { es: 'Linterna', en: 'Flashlight' } },
    { id: '18', emoji: '🎒', group: 'wear', name: { es: 'Mochila', en: 'Backpack' } },
    { id: '19', emoji: '🥪', group: 'food', name: { es: 'Sándwich', en: 'Sandwich' } },
    { id: '20', emoji: '🥤', group: 'food', name: { es: 'Vaso', en: 'Cup' } },
    { id: '21', emoji: '🛹', group: 'travel', name: { es: 'Skate', en: 'Skateboard' } },
    { id: '22', emoji: '🎨', group: 'fun', name: { es: 'Paleta', en: 'Palette' } },
    { id: '23', emoji: '🎻', group: 'music', name: { es: 'Violín', en: 'Violin' } },
    { id: '24', emoji: '🔭', group: 'study', name: { es: 'Telescopio', en: 'Telescope' } },
    { id: '25', emoji: '🧭', group: 'tools', name: { es: 'Brújula', en: 'Compass' } },
    { id: '26', emoji: '💎', group: 'nature', name: { es: 'Diamante', en: 'Diamond' } },
    { id: '27', emoji: '🍄', group: 'nature', name: { es: 'Seta', en: 'Mushroom' } },
    { id: '28', emoji: '🐚', group: 'nature', name: { es: 'Concha', en: 'Shell' } },
    { id: '29', emoji: '🥨', group: 'food', name: { es: 'Pretzel', en: 'Pretzel' } },
    { id: '30', emoji: '🍩', group: 'food', name: { es: 'Donut', en: 'Donut' } }
];

// Expanded actionable, science-backed memory tips (Proposal #13)
export const TIPS_DB = {
    MORNING: [
        {
            title: { es: 'Visualización Exagerada', en: 'Oversized Visualization' },
            desc: {
                es: 'Imagina cada objeto gigante, brillante o en movimiento durante 3 segundos. Lo inusual deja una huella mucho más fuerte.',
                en: 'Picture each object giant, glowing, or moving for 3 seconds. Novelty leaves a far stronger memory trace.'
            }
        },
        {
            title: { es: 'Fichero por Habitaciones', en: 'Room-by-Room Filing' },
            desc: {
                es: 'Asigna cada bloque de tu mañana a una habitación de tu casa (puerta, cocina, silla) para recuperarlo en orden sin esfuerzo.',
                en: 'Assign each part of your morning to a room at home (doorway, kitchen, chair) to recall it in order effortlessly.'
            }
        },
        {
            title: { es: 'Regla de los 5 Segundos', en: '5-Second Snapshot' },
            desc: {
                es: 'Hoy, detente 5 segundos al cambiar de lugar y nombra mentalmente tres detalles: un color, un sonido y una textura.',
                en: 'Today, pause 5 seconds when entering a new place and name three details: one color, one sound, and one texture.'
            }
        },
        {
            title: { es: 'Evoca Antes de Mirar', en: 'Recall Before Checking' },
            desc: {
                es: 'Antes de abrir tus fotos o mensajes de ayer, intenta recordar primero el dato por ti mismo durante 10 segundos.',
                en: 'Before checking yesterday’s photos or texts, try pulling the memory up on your own for 10 seconds first.'
            }
        }
    ],
    EVENING: [
        {
            title: { es: 'Reconstrucción Inversa', en: 'Reverse Replay' },
            desc: {
                es: 'Al acostarte, rebobina mentalmente los últimos 30 minutos hacia atrás. Romper el orden habitual despierta el hipocampo.',
                en: 'In bed, mentally rewind your last 30 minutes backwards. Breaking routine order actively engages the hippocampus.'
            }
        },
        {
            title: { es: 'Fotografía de Gratitud', en: 'Gratitude Snapshot' },
            desc: {
                es: 'Cierra los ojos y guarda una sola imagen nítida del momento más calmado de hoy; la emoción positiva consolida el recuerdo.',
                en: 'Close your eyes and hold one crisp image of your calmest moment today — positive emotion locks memories in.'
            }
        },
        {
            title: { es: 'Palacio de la Memoria', en: 'Memory Palace' },
            desc: {
                es: 'Coloca los objetos de la prueba a lo largo de un camino que conozcas de memoria: entrada, semáforo, esquina, tienda.',
                en: 'Place the memory objects along a route you know by heart: doorway, crosswalk, corner, storefront.'
            }
        },
        {
            title: { es: 'Intención Específica', en: 'Implementation Intention' },
            desc: {
                es: 'Para recordar algo mañana, enlázalo a una señal real: "Justo después de desayunar, voy a...". Es el doble de efectivo.',
                en: 'Tie tomorrow’s intention to a real cue: "Right after breakfast, I will...". Cue-based plans double recall.'
            }
        }
    ],
    RECOVERY: [
        {
            title: { es: 'Una Respiración Antes', en: 'One Breath First' },
            desc: {
                es: 'Si la mente va rápido, haz una exhalación larga antes de mirar los objetos. Bajar la prisa mejora la codificación.',
                en: 'When your mind races, take one long exhale before scanning the objects. Slowing down sharpens encoding.'
            }
        },
        {
            title: { es: 'Historia en Cadena', en: 'Chain Story' },
            desc: {
                es: 'Enlaza los objetos en una escena absurda (el 1 interactúa con el 2, el 2 con el 3). No los repitas sueltos.',
                en: 'Link the objects into one absurd scene (item 1 acts on 2, 2 on 3) instead of repeating them as a list.'
            }
        },
        {
            title: { es: 'El Sueño Consolida', en: 'Sleep Consolidates' },
            desc: {
                es: 'Dormir bien fija lo que entrenaste hoy. Que hayas vuelto al diario ya fortalece tu constancia cognitiva.',
                en: 'Rest locks in what you trained today. Simply showing up strengthens your long-term cognitive habit.'
            }
        }
    ]
};