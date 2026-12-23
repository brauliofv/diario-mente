// js/questions.js
// 6 categories x 17 variants = 102 Morning prompts + 102 Evening prompts = 204 unique bilingual variants

const USED_QUESTIONS_KEY = 'neurolog_used_questions_v1';

// Helper to build compact bilingual prompt objects
const p = (id, mode, category, textEs, textEn, tipEs, tipEn) => ({
    id,
    mode,
    category,
    text: { es: textEs, en: textEn },
    tip: { es: tipEs, en: tipEn }
});

const MORNING_TIPS = {
    morning: [
        ['Viaja mentalmente al instante en que abriste los ojos ayer.', 'Travel mentally back to the moment you opened your eyes yesterday.'],
        ['Recuerda la luz, la temperatura y el primer sonido de ayer.', 'Recall the light, temperature, and first sound of yesterday.'],
        ['Sin prisas: reconstruye el orden real en que despertaste.', 'No rush: rebuild the real order in which you woke up.']
    ],
    midMorning: [
        ['Ubícate en el lugar físico donde pasaste esas horas.', 'Place yourself in the physical spot where you spent those hours.'],
        ['Recupera un detalle pequeño antes de contar lo principal.', 'Retrieve one small detail before summarizing the main event.'],
        ['Sigue el hilo cronológico desde el desayuno hasta el mediodía.', 'Follow the chronological thread from breakfast to noon.']
    ],
    afternoon: [
        ['Apóyate en sabores, aromas y texturas para anclar el recuerdo.', 'Lean on flavors, aromas, and textures to anchor the memory.'],
        ['Imagina la mesa o el plato frente a ti por unos segundos.', 'Picture the table or plate in front of you for a few seconds.'],
        ['Recuerda si comiste con calma o con prisa, y por qué.', 'Recall whether you ate calmly or in a hurry, and why.']
    ],
    midAfternoon: [
        ['Piensa en cómo cambió tu energía después de comer.', 'Notice how your energy shifted after eating.'],
        ['Conecta la tarde con el lugar exacto donde te encontrabas.', 'Connect the afternoon to the exact place you were in.'],
        ['Evoca una escena breve y concreta, como una fotografía.', 'Evoke one short, concrete scene, like a photograph.']
    ],
    spatial: [
        ['Recorre el trayecto en tu mente en primera persona.', 'Walk the route in your mind from a first-person view.'],
        ['Visualiza giros, esquinas, puertas y colores del entorno.', 'Visualize turns, corners, doors, and colors around you.'],
        ['Imagina un mapa 3D visto desde arriba y luego baja a la calle.', 'Picture a 3D map from above, then zoom down to street level.']
    ],
    anecdote: [
        ['Las emociones fijan la memoria: elige un instante vívido.', 'Emotions lock in memory: pick one vivid instant.'],
        ['No hace falta que sea extraordinario; los detalles simples valen oro.', 'It does not have to be dramatic; simple details are gold.'],
        ['Incluye quién estaba, dónde ocurrió y qué pensaste.', 'Include who was there, where it happened, and what you thought.']
    ]
};

const EVENING_TIPS = {
    morning: [
        ['Vuelve al principio de hoy como rebobinando una película.', 'Rewind to the start of today like replaying a film.'],
        ['Ancla el recuerdo en una sensación física: frío, calor o aroma.', 'Anchor the recall in a physical sensation: cold, warmth, or scent.'],
        ['Busca el primer detalle claro antes de avanzar.', 'Find the first clear detail before moving forward.']
    ],
    midMorning: [
        ['Diferencia lo rutinario de lo que cambió hoy.', 'Separate routine from what felt slightly different today.'],
        ['Piensa en el orden: qué hiciste antes y qué vino justo después.', 'Focus on sequence: what came before and right after.'],
        ['Recuerda una voz, un mensaje o una herramienta que usaste.', 'Recall a voice, a message, or a tool you used.']
    ],
    afternoon: [
        ['Reconstruye sabores, colores y temperatura de tu comida de hoy.', 'Rebuild the flavors, colors, and temperature of today’s meal.'],
        ['Si comiste acompañado, recuerda también la conversación.', 'If you ate with others, recall the conversation too.'],
        ['Visualiza la primera cucharada o bocado del almuerzo.', 'Picture the very first bite of your lunch today.']
    ],
    midAfternoon: [
        ['Nota cómo estaba el cielo o la iluminación a esa hora.', 'Recall the sky or indoor lighting around that hour.'],
        ['Identifica la transición entre tu tarea principal y el descanso.', 'Identify the transition between your main task and rest.'],
        ['Busca un momento concreto en vez de un resumen general.', 'Look for one concrete moment instead of a broad summary.']
    ],
    spatial: [
        ['Dibuja mentalmente tu recorrido con puntos de referencia.', 'Sketch your route mentally using clear landmarks.'],
        ['Recuerda qué viste a tu izquierda y derecha en ese lugar.', 'Recall what stood to your left and right in that spot.'],
        ['Revisa mentalmente la distancia, el suelo y los sonidos.', 'Scan the distance, ground texture, and ambient sounds.']
    ],
    anecdote: [
        ['Guarda un instante específico con quién, dónde y qué sentiste.', 'Save one specific moment with who, where, and how you felt.'],
        ['Al escribirlo ahora, ayudas a consolidarlo durante el sueño.', 'Writing it now helps consolidate it while you sleep.'],
        ['Elige algo pequeño que quieras recordar dentro de un mes.', 'Choose something small you would like to remember a month from now.']
    ]
};

const tipFor = (mode, category, idx) => {
    const src = mode === 'MORNING' ? MORNING_TIPS[category] : EVENING_TIPS[category];
    return src[idx % src.length];
};

const buildCategory = (mode, category, pairs) =>
    pairs.map(([es, en], i) => {
        const [tipEs, tipEn] = tipFor(mode, category, i);
        return p(`${mode[0]}_${category}_${i + 1}`, mode, category, es, en, tipEs, tipEn);
    });

// ============================================================
// MORNING POOL (102 variants — Delayed recall of YESTERDAY)
// ============================================================
const MORNING_POOL = [
    ...buildCategory('MORNING', 'morning', [
        ['¿Cuál fue el primer pensamiento o sensación al despertar ayer?', 'What was the very first thought or sensation you had waking up yesterday?'],
        ['¿Qué fue lo primero que viste al abrir los ojos ayer por la mañana?', 'What was the first thing you saw when you opened your eyes yesterday morning?'],
        ['Describe los primeros 10 minutos desde que sonó la alarma o te levantaste ayer.', 'Describe the first 10 minutes after waking up yesterday.'],
        ['¿Cómo estaba la luz y la temperatura en tu habitación ayer al despertar?', 'What were the light and temperature like in your room when you woke up yesterday?'],
        ['¿Qué sonido fue el primero que percibiste ayer por la mañana?', 'What was the very first sound you noticed yesterday morning?'],
        ['¿Quién fue la primera persona con la que hablaste o te cruzaste ayer?', 'Who was the first person you spoke to or saw yesterday?'],
        ['¿Qué desayunaste ayer y a qué sabía exactamente?', 'What did you have for breakfast yesterday, and what did it taste like?'],
        ['¿Con qué ánimo empezaste ayer por la mañana?', 'What mood did you start yesterday morning with?'],
        ['¿Tuviste prisa o calma al prepararte ayer por la mañana? Cuenta por qué.', 'Were you rushed or calm getting ready yesterday morning? Explain why.'],
        ['¿Recuerdas algún aroma concreto de la mañana de ayer (café, jabón, aire)?', 'Do you recall a specific scent from yesterday morning (coffee, soap, air)?'],
        ['¿Qué ropa elegiste ponerte ayer y por qué?', 'What clothes did you choose to wear yesterday, and why?'],
        ['¿Cuál fue la primera tarea o gesto práctico que hiciste ayer?', 'What was the very first practical task or action you did yesterday?'],
        ['¿Revisaste el móvil o algo al despertar ayer? ¿Qué recuerdas haber visto?', 'Did you check your phone after waking up yesterday? What do you recall seeing?'],
        ['¿Cómo te sentías físicamente al levantarte ayer (descansado, tenso, ligero)?', 'How did your body feel when you got up yesterday (rested, tense, light)?'],
        ['¿Saliste de casa ayer por la mañana? Describe el momento de cruzar la puerta.', 'Did you leave home yesterday morning? Describe stepping out the door.'],
        ['¿Recuerdas cómo estaba el clima o el cielo ayer al iniciar el día?', 'Do you remember the weather or sky as yesterday began?'],
        ['¿Qué intención o plan tenías en mente ayer antes de empezar tu rutina?', 'What plan or intention was on your mind yesterday before your routine began?']
    ]),
    ...buildCategory('MORNING', 'midMorning', [
        ['¿Qué sucedió ayer entre el desayuno y la hora de comer?', 'What happened yesterday between breakfast and lunchtime?'],
        ['¿Cuál fue la actividad principal que ocupó tu media mañana ayer?', 'What was the main activity that filled your mid-morning yesterday?'],
        ['¿Con quién interactuaste ayer antes del mediodía?', 'Who did you interact with yesterday before noon?'],
        ['¿Tomaste alguna pausa o bebida a media mañana ayer? Descríbela.', 'Did you take a break or drink mid-morning yesterday? Describe it.'],
        ['¿En qué momento de la mañana de ayer sentiste mayor concentración?', 'When during yesterday morning did you feel most focused?'],
        ['¿Hubo algo que te distrajera o interrumpiera ayer antes de comer?', 'Did anything distract or interrupt you yesterday before lunch?'],
        ['¿Qué lugar físico ocupaste durante más tiempo ayer por la mañana?', 'Which physical spot did you spend the most time in yesterday morning?'],
        ['¿Recuerdas algún mensaje, llamada o noticia de la mañana de ayer?', 'Do you recall a message, call, or piece of news from yesterday morning?'],
        ['¿Qué pequeño pendiente resolviste ayer antes del almuerzo?', 'What small task did you finish yesterday before lunch?'],
        ['¿Cambió tu estado de ánimo a mitad de la mañana de ayer? ¿Qué lo provocó?', 'Did your mood shift mid-morning yesterday? What triggered it?'],
        ['¿Qué conversación breve o frase oíste ayer por la mañana?', 'What short conversation or phrase did you hear yesterday morning?'],
        ['¿Qué objeto usaste más durante la mañana de ayer?', 'What object did you use the most yesterday morning?'],
        ['¿Cómo se sentía el ambiente donde estuviste ayer a media mañana?', 'What was the atmosphere like where you spent yesterday mid-morning?'],
        ['¿Hubo algún retraso, imprevisto o cambio de plan ayer por la mañana?', 'Was there any delay, surprise, or change of plan yesterday morning?'],
        ['¿Qué sonido de fondo predominaba ayer alrededor de las 11?', 'What background sound stood out yesterday around mid-morning?'],
        ['¿Escuchaste música, podcast o silencio ayer por la mañana? ¿Qué recuerdas?', 'Did you listen to music, a podcast, or silence yesterday morning? What do you recall?'],
        ['¿Cómo cerró tu mañana ayer justo antes de pasar al mediodía?', 'How did your morning wrap up yesterday right before noon?']
    ]),
    ...buildCategory('MORNING', 'afternoon', [
        ['¿Qué comiste ayer al mediodía exactamente?', 'What exactly did you eat for lunch yesterday?'],
        ['¿Cuáles fueron los platos o ingredientes de tu comida de ayer?', 'What were the dishes or ingredients in your lunch yesterday?'],
        ['¿Qué fue lo que más te gustó de la comida de ayer?', 'What did you enjoy the most about your meal yesterday?'],
        ['¿Con quién compartiste la mesa ayer o cómo viviste comer solo?', 'Who did you share your table with yesterday, or what was eating solo like?'],
        ['¿Dónde comiste ayer y cómo estaba dispuesto ese espacio?', 'Where did you eat yesterday, and how was that space set up?'],
        ['¿A qué hora comiste ayer aproximadamente y con cuánta hambre llegaste?', 'Around what time did you eat yesterday, and how hungry were you?'],
        ['¿Qué bebida acompañó tu almuerzo de ayer?', 'What drink went with your lunch yesterday?'],
        ['¿Recuerdas el aroma o el primer bocado de tu comida de ayer?', 'Do you recall the aroma or very first bite of yesterday’s meal?'],
        ['¿Preparaste tú la comida ayer o la compraste/te la sirvieron? Describe un detalle.', 'Did you cook yesterday or buy/get served your meal? Describe one detail.'],
        ['¿Qué contraste de textura o temperatura notaste al comer ayer?', 'What texture or temperature contrast did you notice while eating yesterday?'],
        ['¿De qué hablaste o en qué pensaste durante la comida de ayer?', 'What did you talk or think about during yesterday’s meal?'],
        ['¿Comiste algo de postre, fruta o café después de almorzar ayer?', 'Did you have dessert, fruit, or coffee after lunch yesterday?'],
        ['¿Qué fue lo menos memorable o lo más distinto de tu almuerzo de ayer?', 'What felt most different or unexpected about your lunch yesterday?'],
        ['¿Tuviste una comida tranquila o rápida ayer? ¿Qué sentiste al terminar?', 'Was yesterday’s lunch relaxed or rushed? How did you feel afterward?'],
        ['¿Qué colores había en tu plato o en la mesa ayer al mediodía?', 'What colors were on your plate or table yesterday at noon?'],
        ['¿Recuerdas recoger la mesa o salir del lugar tras comer ayer?', 'Do you remember clearing the table or leaving the spot after eating yesterday?'],
        ['¿Hubo algún alimento ayer que te sorprendiera o que no suelas comer?', 'Was there a food yesterday that surprised you or that you rarely eat?']
    ]),
    ...buildCategory('MORNING', 'midAfternoon', [
        ['¿Qué pasó ayer justo después de terminar de comer?', 'What happened yesterday right after you finished eating?'],
        ['¿Cómo estuvo tu nivel de energía ayer por la tarde?', 'How was your energy level yesterday afternoon?'],
        ['¿Cómo fue avanzando y terminando tu tarde de ayer?', 'How did your afternoon unfold and wind down yesterday?'],
        ['¿Cuál fue el momento más productivo o activo de ayer por la tarde?', 'What was the most productive or active moment of yesterday afternoon?'],
        ['¿Hiciste alguna pausa, merienda o paseo ayer por la tarde?', 'Did you take a break, snack, or walk yesterday afternoon?'],
        ['¿Con quién hablaste o coincidiste ayer después de mediodía?', 'Who did you speak with or run into yesterday afternoon?'],
        ['¿Qué detalle visual o de luz recuerdas del atardecer de ayer?', 'What visual detail or lighting do you remember from late yesterday afternoon?'],
        ['¿Hubo algún reto o momento pesado ayer por la tarde? ¿Cómo lo manejaste?', 'Was there a challenge or heavy moment yesterday afternoon? How did you handle it?'],
        ['¿Qué te dio un respiro o un pequeño gusto ayer por la tarde?', 'What gave you a breather or small joy yesterday afternoon?'],
        ['¿Recuerdas qué hiciste en la última hora de sol de ayer?', 'Do you remember what you did during the last hour of daylight yesterday?'],
        ['¿Cómo cambiaste de la actividad principal al descanso ayer?', 'How did you transition from your main tasks to resting yesterday?'],
        ['¿Qué aprendiste o notaste de nuevo ayer por la tarde?', 'What did you learn or notice for the first time yesterday afternoon?'],
        ['¿Estuviste dentro o fuera de casa ayer por la tarde? Describe el ambiente.', 'Were you indoors or outdoors yesterday afternoon? Describe the setting.'],
        ['¿Qué canción, voz o ruido escuchaste ayer al caer la tarde?', 'What song, voice, or sound did you hear yesterday toward evening?'],
        ['¿Qué cenaste ayer o cómo cerraste el día en cuanto a comida?', 'What did you have for dinner yesterday, or how did you end the day food-wise?'],
        ['¿Cómo te sentías mentalmente ayer al llegar la noche?', 'How did you feel mentally as night arrived yesterday?'],
        ['¿Qué fue lo último que hiciste ayer antes de quedarte dormido?', 'What was the very last thing you did yesterday before falling asleep?']
    ]),
    ...buildCategory('MORNING', 'spatial', [
        ['Describe un trayecto que hiciste ayer de principio a fin.', 'Describe one route you took yesterday from start to finish.'],
        ['Visualiza una habitación o sala donde estuviste ayer y ubica 4 objetos.', 'Visualize a room you were in yesterday and place 4 objects inside it.'],
        ['¿Qué había a tu derecha y a tu izquierda en tu lugar principal de ayer?', 'What was to your right and left in your main spot yesterday?'],
        ['Reconstruye los pasos desde la puerta de entrada hasta donde te sentaste ayer.', 'Rebuild the steps from the front door to where you sat yesterday.'],
        ['¿Qué calle, pasillo o esquina recuerdas con mayor claridad de ayer?', 'Which street, hallway, or corner from yesterday do you picture most clearly?'],
        ['Describe un espacio abierto (plaza, parque, calle) que atravesaste ayer.', 'Describe an open space (square, park, street) you crossed yesterday.'],
        ['¿Cuántos giros o puertas recuerdas en un recorrido de ayer?', 'How many turns or doors do you recall along a path you took yesterday?'],
        ['Imagina el lugar donde pasaste la tarde de ayer visto desde arriba.', 'Picture the place where you spent yesterday afternoon from above.'],
        ['¿Qué detalle del suelo, paredes o techo recuerdas de un sitio que visitaste ayer?', 'What detail about the floor, walls, or ceiling do you recall from a place yesterday?'],
        ['Describe el camino que hiciste ayer para ir por agua, comida o al baño.', 'Describe the path you walked yesterday to grab water, food, or step away.'],
        ['¿Dónde dejaste tus llaves, móvil o bolsa ayer y cómo lucía ese rincón?', 'Where did you leave your keys, phone, or bag yesterday, and what did that spot look like?'],
        ['¿Qué edificio, cartel o punto de referencia viste ayer en un traslado?', 'What building, sign, or landmark did you notice while moving around yesterday?'],
        ['¿Hubo algún sitio con mucha gente ayer? Recuerda cómo te moviste por él.', 'Was there a crowded place yesterday? Recall how you navigated through it.'],
        ['Describe cómo entraba la luz natural en un espacio donde estuviste ayer.', 'Describe how natural light entered a space you spent time in yesterday.'],
        ['¿Recuerdas el recorrido más corto pero distinto que hiciste ayer?', 'Recall a short but distinct path you walked yesterday.'],
        ['Ubica mentalmente el norte o la dirección de salida en un lugar que pisaste ayer.', 'Mentally locate the exit direction in a place you visited yesterday.'],
        ['Reconstruye cómo quedó ordenada una mesa o escritorio que usaste ayer.', 'Reconstruct how a table or desk you used yesterday was arranged.']
    ]),
    ...buildCategory('MORNING', 'anecdote', [
        ['Cuenta algo curioso o llamativo que te ocurrió ayer.', 'Share something curious or notable that happened to you yesterday.'],
        ['¿Cuál fue el instante más calmado o agradable de ayer?', 'What was the calmest or most pleasant moment of yesterday?'],
        ['¿Qué sonrisa o gesto amable recuerdas del día de ayer?', 'What smile or kind gesture do you remember from yesterday?'],
        ['¿Hubo alguna frase textual que alguien dijo ayer y se te quedó grabada?', 'Was there an exact phrase someone said yesterday that stayed with you?'],
        ['¿Qué pequeño momento de ayer te gustaría conservar en la memoria?', 'What small moment from yesterday would you like to keep in your memory?'],
        ['¿Te sorprendió algo ayer, por mínimo que fuera?', 'Did anything surprise you yesterday, no matter how small?'],
        ['Describe un instante de ayer en el que te reíste o te sentiste ligero.', 'Describe a moment yesterday when you laughed or felt light.'],
        ['¿Qué pequeño obstáculo de ayer superaste o viste desde otro ángulo?', 'What small obstacle yesterday did you overcome or see differently?'],
        ['Si ayer fuera una escena de película, ¿cuál sería el plano principal?', 'If yesterday were a movie scene, what would the main shot be?'],
        ['¿Qué aprendizaje o idea breve te dejó el día de ayer?', 'What brief lesson or insight did yesterday leave you with?'],
        ['¿A quién miraste o escuchaste ayer con atención genuina?', 'Who did you look at or listen to yesterday with genuine attention?'],
        ['¿Qué cosa sencilla hiciste ayer que agradeces hoy?', 'What simple thing did you do yesterday that you appreciate today?'],
        ['Cuenta un detalle que casi pasó desapercibido ayer.', 'Tell one detail from yesterday that almost went unnoticed.'],
        ['¿Qué emoción sentiste con más intensidad ayer y qué la desencadenó?', 'What emotion did you feel most strongly yesterday, and what sparked it?'],
        ['¿Hubo algún color, sombra o imagen estética que te llamara la atención ayer?', 'Was there a color, shadow, or visual scene that caught your eye yesterday?'],
        ['Si tuvieras que ponerle un título al día de ayer, ¿cuál sería y por qué?', 'If you had to give yesterday a title, what would it be and why?'],
        ['¿Qué contraste hubo ayer entre lo que esperabas y lo que realmente pasó?', 'What contrast was there yesterday between what you expected and what actually happened?']
    ])
];

// ============================================================
// EVENING POOL (102 variants — Consolidation of TODAY)
// ============================================================
const EVENING_POOL = [
    ...buildCategory('EVENING', 'morning', [
        ['¿Cuál fue tu primera interacción o pensamiento al despertar hoy?', 'What was your very first interaction or thought upon waking up today?'],
        ['¿Qué es lo primero que recuerdas de hoy al abrir los ojos?', 'What is the very first thing you remember from opening your eyes today?'],
        ['Describe tus primeros 10 minutos de la mañana de hoy.', 'Describe the first 10 minutes of your morning today.'],
        ['¿Qué olor, temperatura o luz marcó tu despertar hoy?', 'What scent, temperature, or light marked your waking up today?'],
        ['¿Cuál fue el primer sonido que oíste hoy al comenzar el día?', 'What was the first sound you heard as your day started today?'],
        ['¿Cómo te sentías físicamente al levantarte hoy?', 'How did your body feel when you got out of bed today?'],
        ['¿Qué desayunaste hoy y qué detalle de sabor recuerdas?', 'What did you have for breakfast today, and what flavor detail stands out?'],
        ['¿Quién fue la primera persona con la que cruzaste palabra o mensaje hoy?', 'Who was the first person you spoke or texted with today?'],
        ['¿Empezaste hoy con calma o con prisa? Cuenta qué ocurrió.', 'Did you start today calmly or in a rush? Share what happened.'],
        ['¿Qué fue lo primero que hiciste con tus manos esta mañana?', 'What was the first thing you did with your hands this morning?'],
        ['¿Cómo estaba el clima o el cielo esta mañana al empezar tu día?', 'What was the weather or sky like this morning as your day began?'],
        ['¿Qué prenda elegiste ponerte hoy y por qué?', 'What did you choose to wear today, and why?'],
        ['¿Recuerdas el momento exacto de salir de casa o empezar tu actividad hoy?', 'Do you recall the exact moment you stepped out or began your work today?'],
        ['¿Con qué pensamiento o preocupación despertaste hoy?', 'What thought or focus was already on your mind when you woke today?'],
        ['¿Qué bebida caliente o fría tomaste primero hoy?', 'What warm or cold drink did you have first today?'],
        ['¿Hubo algo distinto en tu rutina de hoy al despertar?', 'Was anything different about your wake-up routine today?'],
        ['¿Qué intención tenías al comenzar esta mañana?', 'What intention did you carry as this morning started?']
    ]),
    ...buildCategory('EVENING', 'midMorning', [
        ['¿Qué sucedió hoy entre el desayuno y el almuerzo?', 'What happened today between breakfast and lunch?'],
        ['¿En qué se centró tu energía durante la media mañana de hoy?', 'What did your energy focus on during mid-morning today?'],
        ['¿Con quién hablaste, colaboraste o coincidiste hoy antes de comer?', 'Who did you talk to, work with, or cross paths with before lunch today?'],
        ['¿Tuviste alguna pausa o distracción a media mañana hoy?', 'Did you have a break or distraction mid-morning today?'],
        ['¿Qué tarea concreta avanzaste o terminaste hoy por la mañana?', 'What concrete task did you move forward or finish this morning?'],
        ['¿Qué lugar ocupaste durante la mayor parte de esta mañana?', 'Which spot did you spend most of this morning in?'],
        ['¿Recuerdas alguna llamada, correo o mensaje importante de esta mañana?', 'Do you remember a call, email, or message from this morning?'],
        ['¿Hubo un cambio de ritmo o plan hoy antes del mediodía?', 'Was there a change of pace or plan before noon today?'],
        ['¿Qué frase o comentario escuchaste hoy por la mañana?', 'What phrase or comment did you hear this morning?'],
        ['¿Cómo fue tu nivel de atención o foco hoy antes de comer?', 'How was your attention or focus before lunch today?'],
        ['¿Qué objeto o herramienta usaste más durante esta mañana?', 'What object or tool did you use the most this morning?'],
        ['¿Tomaste agua, café o algún tentempié hoy a media mañana?', 'Did you grab water, coffee, or a snack mid-morning today?'],
        ['¿Qué detalle ambiental recuerdas de esta mañana (luz, ruido, orden)?', 'What environmental detail do you recall from this morning (light, noise, layout)?'],
        ['¿Qué te costó más esfuerzo o concentración hoy por la mañana?', 'What took the most effort or concentration for you this morning?'],
        ['¿Qué momento de esta mañana se pasó más rápido o más lento?', 'Which moment this morning flew by or dragged on?'],
        ['¿Escuchaste algo de fondo hoy por la mañana? Describe el instante.', 'Did you listen to anything in the background this morning? Describe the moment.'],
        ['¿Cómo terminó tu bloque de la mañana hoy justo antes de comer?', 'How did your morning wrap up today right before lunch?']
    ]),
    ...buildCategory('EVENING', 'afternoon', [
        ['¿Qué comiste hoy exactamente?', 'What exactly did you eat today?'],
        ['¿Cuáles fueron los platos o ingredientes de tu comida de hoy?', 'What were the dishes or ingredients in your lunch today?'],
        ['¿Qué fue lo que más te gustó de la comida de hoy?', 'What did you enjoy the most about today’s meal?'],
        ['¿Con quién comiste hoy o cómo fue comer a solas?', 'Who did you eat with today, or what was eating solo like?'],
        ['¿Dónde comiste hoy y qué había alrededor de la mesa?', 'Where did you eat today, and what was around the table?'],
        ['¿A qué hora comiste hoy y cuánta hambre tenías?', 'What time did you eat today, and how hungry were you?'],
        ['¿Qué bebida acompañó tu comida de hoy?', 'What drink did you have with your meal today?'],
        ['Describe el olor, la textura o el sabor más claro de tu almuerzo de hoy.', 'Describe the clearest scent, texture, or flavor of today’s lunch.'],
        ['¿Cocinaste hoy o comiste fuera/algo listo? Cuenta un detalle.', 'Did you cook today or eat out/grab something ready? Share one detail.'],
        ['¿Qué conversación o pensamiento te acompañó mientras comías hoy?', 'What conversation or thought accompanied you while eating today?'],
        ['¿Tomaste algo después de comer hoy (café, fruta, postre, infusión)?', 'Did you have anything after eating today (coffee, fruit, dessert, tea)?'],
        ['¿Comiste con tranquilidad o deprisa hoy? ¿Cómo te sentiste después?', 'Did you eat peacefully or quickly today? How did you feel afterward?'],
        ['¿Qué colores o presentación tenía tu plato hoy?', 'What colors or presentation did your plate have today?'],
        ['¿Hubo algún sonido ambiente memorable mientras comías hoy?', 'Was there a memorable ambient sound while you ate today?'],
        ['¿Probaste algo nuevo hoy o repetiste una comida conocida?', 'Did you try something new today or repeat a familiar meal?'],
        ['¿Qué temperatura tenía la comida y el lugar donde almorzaste hoy?', 'What was the temperature of the food and room where you ate today?'],
        ['¿Recuerdas el gesto de recoger o levantarte tras comer hoy?', 'Do you remember clearing up or standing up after lunch today?']
    ]),
    ...buildCategory('EVENING', 'midAfternoon', [
        ['¿Qué pasó hoy después de comer?', 'What happened today after lunch?'],
        ['¿Cómo varió tu nivel de energía durante la tarde de hoy?', 'How did your energy shift during today’s afternoon?'],
        ['¿Cuál fue la parte más activa de tu tarde de hoy?', 'What was the most active part of your afternoon today?'],
        ['¿Hiciste alguna pausa, caminata o merienda hoy por la tarde?', 'Did you take a break, walk, or snack this afternoon?'],
        ['¿Qué luz o ambiente recuerdas de la última parte de la tarde hoy?', 'What light or atmosphere do you recall from late this afternoon?'],
        ['¿Con quién interactuaste hoy después de mediodía?', 'Who did you interact with after noon today?'],
        ['¿Qué problema pequeño o tarea resolviste hoy por la tarde?', 'What small problem or task did you solve this afternoon?'],
        ['¿Qué instante de esta tarde te dio calma o satisfacción?', 'What moment this afternoon brought you calm or satisfaction?'],
        ['¿Qué cambió hoy al terminar tus obligaciones principales?', 'What shifted today once your main responsibilities ended?'],
        ['¿Estuviste dentro o fuera hoy por la tarde? Describe un detalle del entorno.', 'Were you indoors or outdoors this afternoon? Describe one detail of the setting.'],
        ['¿Qué sonido, voz o música marcó tu tarde hoy?', 'What sound, voice, or music marked your afternoon today?'],
        ['¿Tuviste algún momento de cansancio o distracción hoy por la tarde?', 'Did you hit a tired or distracted moment this afternoon?'],
        ['¿Qué hiciste hoy al caer la tarde o anochecer?', 'What did you do today around dusk or nightfall?'],
        ['¿Qué cenaste o tomaste esta noche?', 'What did you have for dinner or drink this evening?'],
        ['¿Qué te llevas en mente al acercarse el final del día?', 'What is on your mind as the day comes to a close?'],
        ['¿Cómo sentiste tu cuerpo hoy al volver a casa o detenerte?', 'How did your body feel today when you got home or slowed down?'],
        ['¿Qué cosa dejaste lista hoy para estar más tranquilo mañana?', 'What did you set up today to make tomorrow feel easier?']
    ]),
    ...buildCategory('EVENING', 'spatial', [
        ['Describe un trayecto que recorriste hoy con el mayor detalle visual posible.', 'Describe a route you walked or traveled today in vivid visual detail.'],
        ['Reconstruye una estancia en la que estuviste hoy y nombra 4 objetos y su posición.', 'Reconstruct a room you were in today and name 4 objects and where they sat.'],
        ['¿Qué había frente a ti, a tu izquierda y a tu derecha en tu sitio principal de hoy?', 'What was in front of you, to your left, and to your right in your main spot today?'],
        ['Visualiza tu camino desde la entrada hasta tu cama o sofá esta noche.', 'Visualize your walk from the front door to where you are relaxing tonight.'],
        ['¿Qué esquina, calle o pasillo de hoy recuerdas con más nitidez?', 'Which corner, street, or hallway from today do you remember most vividly?'],
        ['Describe el entorno abierto más amplio por el que pasaste hoy.', 'Describe the widest open environment you passed through today.'],
        ['¿Cuántos giros, escalones o puertas cruzaste en un traslado de hoy?', 'How many turns, steps, or doors did you cross on one trip today?'],
        ['Imagina el espacio de tu tarde de hoy visto como un plano desde arriba.', 'Picture the space of your afternoon today as a top-down map.'],
        ['¿Qué textura de suelo, pared o mobiliario recuerdas de un lugar de hoy?', 'What floor, wall, or furniture texture do you recall from a place today?'],
        ['Describe cómo lucía hoy tu mesa, escritorio o encimera antes de recoger.', 'Describe how your table, desk, or counter looked today before tidying up.'],
        ['¿Dónde colocaste tus objetos personales (llaves, gafas, móvil) hoy?', 'Where did you set down your personal items (keys, glasses, phone) today?'],
        ['¿Qué punto de referencia visual (color, cartel, árbol) viste en tu recorrido hoy?', 'What visual landmark (color, sign, tree) did you spot along your way today?'],
        ['Describe el contraste entre dos lugares distintos en los que estuviste hoy.', 'Describe the contrast between two different places you were in today.'],
        ['¿Cómo se distribuía la luz y la sombra en una habitación que usaste hoy?', 'How were light and shadow distributed in a room you used today?'],
        ['Recuerda un lugar por el que pasaste hoy y mira mentalmente hacia atrás.', 'Recall a spot you walked through today and look back over your shoulder mentally.'],
        ['¿En qué punto del día caminaste más? Reconstruye el espacio.', 'When did you walk the most today? Rebuild the space around you.'],
        ['Describe la vista exacta que tenías por la ventana más cercana hoy.', 'Describe the exact view through the nearest window you passed today.']
    ]),
    ...buildCategory('EVENING', 'anecdote', [
        ['Cuenta un momento destacable o memorable de hoy.', 'Share a standout or memorable moment from today.'],
        ['¿Cuál fue el instante más sereno de todo tu día de hoy?', 'What was the calmest instant of your entire day today?'],
        ['¿Qué pequeño gesto propio o ajeno agradeces hoy?', 'What small gesture by you or someone else are you grateful for today?'],
        ['¿Qué frase o palabra curiosa escuchaste o leíste hoy?', 'What curious phrase or word did you hear or read today?'],
        ['¿Qué fue lo más inesperado de hoy, aunque fuera diminuto?', 'What was the most unexpected thing today, even if tiny?'],
        ['Describe un momento de conexión o sonrisa que tuviste hoy.', 'Describe a moment of connection or laughter you had today.'],
        ['¿Qué pequeño obstáculo de hoy te enseñó algo o te hizo adaptarte?', 'What small obstacle today taught you something or made you adapt?'],
        ['¿Hubo una escena, color o sombra que te llamó la atención hoy?', 'Was there a scene, color, or shadow that caught your eye today?'],
        ['Si hoy fuera un capítulo de libro, ¿qué título le pondrías y por qué?', 'If today were a book chapter, what title would you give it and why?'],
        ['¿Qué detalle sencillo de hoy merece ser recordado dentro de un año?', 'What simple detail from today deserves to be remembered a year from now?'],
        ['¿Qué emoción predominó en ti hoy y en qué instante se notó más?', 'What emotion stood out most today, and when did you notice it clearest?'],
        ['¿A quién viste hoy cuyo gesto o expresión aún recuerdas?', 'Who did you see today whose gesture or expression you still remember?'],
        ['Cuenta algo cotidiano de hoy pero enfocándote en un solo detalle.', 'Describe something ordinary from today by zooming in on a single detail.'],
        ['¿Qué pensamiento breve o idea nueva cruzó tu mente hoy?', 'What brief thought or new idea crossed your mind today?'],
        ['¿Qué parte de hoy disfrutaste más con los sentidos?', 'Which part of today did you enjoy most through your senses?'],
        ['¿De qué momento de hoy te sientes satisfecho o en paz?', 'Which moment from today leaves you feeling satisfied or at peace?'],
        ['¿Qué intención pequeña quieres llevar de hoy hacia mañana?', 'What small intention do you want to carry from today into tomorrow?']
    ])
];

export const QUESTION_BANK = {
    MORNING: MORNING_POOL,
    EVENING: EVENING_POOL
};

export const QUESTION_COUNTS = {
    MORNING: MORNING_POOL.length,
    EVENING: EVENING_POOL.length
};

const loadUsedMap = () => {
    try {
        const raw = localStorage.getItem(USED_QUESTIONS_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch {
        return {};
    }
};

const saveUsedMap = (map) => {
    try {
        localStorage.setItem(USED_QUESTIONS_KEY, JSON.stringify(map));
    } catch {
        // Ignore storage quota issues
    }
};

/**
 * Picks one prompt variant per category for the given mode (`MORNING` or `EVENING`),
 * avoiding recently used IDs so questions feel fresh across sessions.
 * Used identically for both APP and PAPER modes.
 */
export function pickSessionQuestions(mode, categories) {
    const normalizedMode = mode === 'MORNING' ? 'MORNING' : 'EVENING';
    const pool = QUESTION_BANK[normalizedMode];
    const usedMap = loadUsedMap();
    const selected = {};

    categories.forEach((category) => {
        const bucketKey = `${normalizedMode}:${category}`;
        const candidates = pool.filter((q) => q.category === category);
        let usedIds = Array.isArray(usedMap[bucketKey]) ? usedMap[bucketKey] : [];

        let available = candidates.filter((q) => !usedIds.includes(q.id));
        if (available.length === 0) {
            // Reset cycle while avoiding the single most recent question if possible
            const lastId = usedIds[usedIds.length - 1];
            usedIds = [];
            available = candidates.filter((q) => q.id !== lastId);
            if (available.length === 0) available = candidates;
        }

        const chosen = available[Math.floor(Math.random() * available.length)];
        usedIds.push(chosen.id);
        usedMap[bucketKey] = usedIds;
        selected[category] = chosen;
    });

    saveUsedMap(usedMap);
    return selected;
}
