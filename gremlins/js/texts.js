window.TEXTS = {
  intro: [
    { t: 'Vuelo 404, medianoche', d: 'Cuatro horas sobre el océano. Todo tranquilo... demasiado tranquilo, según el motor número 2.' },
    { t: 'Se escaparon los gremlins', d: 'Unos gremlins salieron de la bodega de carga y empezaron a desarmar el avión tornillo por tornillo.' },
    { t: 'Pip, a la cabina', d: 'Pip, mecánico diminuto del motor 2, debe llegar a la cabina antes de que el avión pierda altura.' },
    { t: 'Cinco zonas, cinco jefes', d: 'Cruza cinco zonas del avión, vence a cada jefe gremlin y llega a la cabina antes del amanecer. ¡Vamos!' }
  ],
  ending: [
    { t: 'El Rey ya no pelea', d: 'El Rey Gremlin baja la corona. Solo quería ver el amanecer desde la ventana de la cabina.' },
    { t: 'Pip entiende', d: 'Pip le abre la puerta de la cabina y deja que el Rey vea el sol salir sobre las nubes.' },
    { t: 'Amanece', d: 'El sol cruza las nubes y tiñe el mar de naranja. Por una vez, el avión vuela tranquilo.' },
    { t: 'Aterrizaje feliz', d: 'Los gremlins se quedan como tripulación: mecánicos diminutos con gorrita. ¡Aterrizaje perfecto!' }
  ],
  chars: {
    pip:   { name: 'Pip',  bio: 'Mecánico diminuto del motor 2. Pequeño pero valiente.' },
    lola:  { name: 'Lola', bio: 'Azafata con carrito de bebidas. Sirve, rescata y no pide propina.' },
    michi: { name: 'Capitán Michi', bio: 'El gato del capitán. Tiene 7 vidas y revive una vez.' },
    leo:   { name: 'Leo', bio: 'Niño del asiento 32B. Lanza aviones de papel con puntería.' }
  },
  zones: {
    economica: {
      name: 'Clase Económica',
      intro: 'Aquí su capitán. Por favor, mantengan los brazos dentro: hay gremlins en el pasillo.',
      clear: 'Pasillo despejado. Los gremlins dejaron unas galletas. Gracias por su paciencia.'
    },
    cocina: {
      name: 'La Cocina',
      intro: 'Aquí su capitán. El menú de hoy es sopa de tornillos. Es broma. Casi.',
      clear: 'Ollas recuperadas. El chef pidió disculpas y un descanso largo.'
    },
    bodega: {
      name: 'Bodega de Carga',
      intro: 'Aquí su capitán. Las maletas de la bodega están un poco más vivas de lo habitual.',
      clear: 'Bodega despejada. Las maletas prometieron portarse bien. Por ahora.'
    },
    ala: {
      name: 'El Ala',
      intro: 'Aquí su capitán. Vamos a volar sobre el ala. Sujeten sus gorritos, que hace viento.',
      clear: 'El ala está firme. Los remaches, en cambio, siguen perdidos.'
    },
    cabina: {
      name: 'Cabina de Mando',
      intro: 'Aquí su capitán. Ya casi llegamos. Michi, deja de jugar con los controles.',
      clear: 'Cabina alcanzada. Ahora falta lo más difícil: dejar que salga el sol.'
    }
  },
  bosses: {
    reclinable: { name: 'Señor Reclinable', taunt: '¡Reclina tu asiento, humano! Ahora vas a sentir cada bache.' },
    chef:       { name: 'Chef Gremlón', taunt: '¡Hoy el menú eres tú! Prepárate, que lanzo cacerolas.' },
    maleta:     { name: 'La Maleta Mimic', taunt: 'Ábreme con cuidado... ¡o te devoro el equipaje entero!' },
    turbo:      { name: 'Turbo Gremlin', taunt: '¡Soy el viento del motor 2! Apártate o te mando a la bodega.' },
    rey:        { name: 'El Rey Gremlin', taunt: 'Nadie cruza mi cabina sin pedir permiso. ¿Tienes permiso?' }
  },
  enemies: {
    comun: 'Gremlin Común',
    veloz: 'Gremlin Veloz',
    gordo: 'Gremlin Tanque',
    murcielago: 'Gremlin Murciélago',
    tirador: 'Gremlin Tirador',
    bomba: 'Gremlin Bomba',
    tornillo: 'Tornillos Voladores',
    divisor: 'Gremlin Divisor',
    chispa: 'Gremlin Chispa',
    ladron: 'Gremlin Ladrón'
  },
  weapons: {
    llave: { name: 'Llave Inglesa', desc: 'Llave que sale volando y regresa a tu mano.' },
    cacahuates: { name: 'Cacahuates', desc: 'Disparo en abanico de cacahuates. Poco elegante, muy eficaz.' },
    carrito: { name: 'Carrito de Bebidas', desc: 'Carrito que embiste en línea recta. Cuidado con las latas.' },
    cafe: { name: 'Café Hirviendo', desc: 'Lanzas una taza que deja un charco que arde por un rato.' },
    cinta: { name: 'Cinta Adhesiva', desc: 'Trampas pegajosas en el suelo que frenan a los gremlins.' },
    extintor: { name: 'Extintor', desc: 'Cono de espuma que empuja a los enemigos hacia atrás.' },
    helice: { name: 'Hélice', desc: 'Aspas que giran a tu alrededor y cortan todo lo cercano.' },
    cinturon: { name: 'Señal de Cinturón', desc: 'Un anillo de ¡ding! que empuja a todo lo que tienes cerca.' },
    mascarilla: { name: 'Mascarillas de Oxígeno', desc: 'Caen del techo sobre los enemigos cercanos. ¡Respira hondo!' },
    avion: { name: 'Avión de Papel', desc: 'Aviones de papel que persiguen al enemigo más cercano.' },
    almohada: { name: 'Almohada de Viaje', desc: 'Rebota en los bordes del avión una y otra vez.' },
    garras: { name: 'Garras', desc: 'Zarpazos de Michi a todo lo que tengas cerca.' }
  },
  evolutions: {
    llave: { name: 'Llave Turbo', desc: 'Vuela más rápido, da más vueltas y corta más fuerte.' },
    cacahuates: { name: 'Lluvia de Pretzels', desc: 'Pretzels por todas partes, y en más direcciones.' },
    carrito: { name: 'Carrito Desbocado', desc: 'Embiste dos veces por cada pasada, sin frenos.' },
    cafe: { name: 'Cafetera Volcánica', desc: 'Deja charcos más grandes y que duran más tiempo.' },
    cinta: { name: 'Telaraña Magnética', desc: 'Trampas más grandes que atrapan y frenan más.' },
    extintor: { name: 'Cañón de Espuma', desc: 'Espuma más potente que empuja mucho más lejos.' },
    helice: { name: 'Turbina Jet', desc: 'Más aspas, más rápidas, y girando más cerca de ti.' },
    cinturon: { name: 'Alarma de Emergencia', desc: 'Ondas de ¡ding! más grandes y con más daño.' },
    mascarilla: { name: 'Despresurización', desc: 'Caen más máscaras y aturden a los enemigos.' },
    avion: { name: 'Escuadrilla de Papel', desc: 'Lanza varios aviones que persiguen a distintos enemigos.' },
    almohada: { name: 'Almohada Supersónica', desc: 'Rebota más rápido y atraviesa a los enemigos.' },
    garras: { name: 'Garras de Tigre', desc: 'Zarpazos dobles, más rápidos y con más daño.' }
  },
  passives: {
    botas: { name: 'Botas Antideslizantes', desc: 'Te da más velocidad de movimiento.' },
    expreso: { name: 'Café Expreso', desc: 'Reduce el tiempo de recarga de tus armas.' },
    caja: { name: 'Caja de Herramientas', desc: 'Aumenta el daño de todas tus armas.' },
    manual: { name: 'Manual de Seguridad', desc: 'Te da más armadura: recibes menos daño.' },
    chaleco: { name: 'Chaleco Salvavidas', desc: 'Aumenta tu vida máxima.' },
    iman: { name: 'Imán de Equipaje', desc: 'Aumenta el radio para recoger gemas.' },
    audifonos: { name: 'Audífonos', desc: 'Aumenta el área de efecto de tus ataques.' },
    pasaporte: { name: 'Pasaporte', desc: 'Ganas más experiencia por cada gremlin derrotado.' },
    snack: { name: 'Bolsita de Snacks', desc: 'Recuperas un poco de vida con el tiempo.' },
    reloj: { name: 'Reloj de Pulsera', desc: 'Hace que tus efectos duren más tiempo.' },
    megafono: { name: 'Megáfono', desc: 'Suma +1 proyectil a las armas que disparan.' }
  },
  gameOver: [
    'Aquí su capitán. Hemos perdido altura, pero no el buen humor. Gracias por volar con nosotros.',
    'Aquí su capitán. El motor 2 se rindió. Intentaremos otra vez en el próximo vuelo.',
    'Señores pasajeros, la cabina pide un minuto de silencio por los tornillos perdidos.',
    'Michi ha gastado sus siete vidas. Mañana le compramos atún extra.',
    'Abróchense los cinturones para el siguiente intento. Esta vez, sin gremlins a bordo.',
    'Vuelo 404, aterrizaje cancelado. Vuelvan a sus asientos y prueben de nuevo.'
  ],
  bossDown: [
    '¡Un jefe menos! El avión suena un poquito mejor.',
    '¡Jefe derrotado! Los gremlins ya están pensando en otro plan.',
    '¡Bien hecha, Lola! Reparte pretzels a la tripulación como premio.',
    'Caída espectacular. Michi lo presume moviendo la cola con orgullo.',
    '¡Uno más en la lista! Pip ya huele el aceite de la siguiente zona.'
  ],
  tips: [
    'Evoluciona un arma: nivel máximo, su pasiva pareada, y luego abre un cofre de jefe o élite.',
    'Rompe maletas para conseguir comida y objetos. Nunca subestimes el equipaje.',
    'El gremlin ladrón suelta muchas gemas. Persíguelo, aunque corra como loco.',
    'Los niveles de Turbulencia dan más Millas. Más difícil significa más recompensa.',
    'Michi revive una vez por partida. Úsalo bien y no gastes su segunda vida por tontería.',
    'El juego se guarda solo si sales de la app. Puedes cerrarla sin miedo.',
    'Activa el modo ahorro de batería en Ajustes si el móvil se calienta demasiado.',
    'Mueve a Pip en línea recta para esquivar a los gremlins que embisten.',
    'Las armas se combinan bien: la cinta frena y el carrito atropella.',
    'Los cofres de élite dan pasivas útiles. Vale la pena detenerse a abrirlos.'
  ],
  achievements: {
    primer_vuelo: { name: 'Pasajero Frecuente', desc: 'Completa la Clase Económica' },
    cocinero: { name: 'El Chef Ya No Cocina', desc: 'Derrota al Chef Gremlón' },
    aterrizaje: { name: 'Aterrizaje Sin Rebote', desc: 'Termina el vuelo completo' },
    mil: { name: 'Mil y Una Tuercas', desc: 'Derrota 1000 gremlins en una partida' },
    cien_mil: { name: 'Tornillero Legendario', desc: 'Derrota 10 000 gremlins en total' },
    evolucion: { name: 'Ascenso de Categoría', desc: 'Evoluciona un arma' },
    tres_evos: { name: 'Trío Evolutivo', desc: 'Ten 3 armas evolucionadas a la vez' },
    nivel30: { name: 'Nivel de Crucero', desc: 'Llega a nivel 30 en una partida' },
    intacto: { name: 'Ni un Rasguño a Bordo', desc: 'Derrota a un jefe sin recibir daño' },
    ladron: { name: 'Cazador de Gemas Fugitivas', desc: 'Atrapa a 10 gremlins ladrones' },
    maletas: { name: 'Equipaje Sin Dueño', desc: 'Rompe 50 maletas' },
    turbulencia5: { name: 'Mareado Pero Feliz', desc: 'Termina el vuelo en Turbulencia 5' },
    turbulencia10: { name: 'Cinturón Bien Apretado', desc: 'Termina el vuelo en Turbulencia 10' },
    todos: { name: 'Tripulación Completa', desc: 'Termina el vuelo con los 4 personajes' },
    millonario: { name: 'Millonario Viajero', desc: 'Junta 5000 Millas en total' },
    sinfin: { name: 'Vuelo Sin Fin, Sin Escalas', desc: 'Sobrevive 30 minutos en Vuelo Sin Fin' }
  }
};
