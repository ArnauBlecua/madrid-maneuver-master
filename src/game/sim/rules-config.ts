// Fault catalogue and PROVISIONAL evaluation rules for this prototype.
// They are inspired by, but are NOT, the official DGT criteria. Tweak freely.

export type Severity = "leve" | "deficiente" | "eliminatoria";

export type ViolationType =
  | "semaforo_rojo"
  | "stop"
  | "velocidad"
  | "sentido_contrario"
  | "colision_vehiculo"
  | "atropello"
  | "intermitente"
  | "acera"
  | "instrucciones"
  | "ceder_paso"
  | "ceder_peaton"
  | "colision_obstaculo"
  | "recorrido_incompleto"
  | "cambio_marcha"
  | "calado"
  | "distancia_seguridad"
  | "marcha_inadecuada"
  | "marcha_atras";

export interface ViolationDef {
  title: string;
  severity: Severity;
  explanation: string;
  tip: string;
}

export const VIOLATIONS: Record<ViolationType, ViolationDef> = {
  semaforo_rojo: {
    title: "Rebasar un semáforo en rojo",
    severity: "eliminatoria",
    explanation: "La luz roja obliga a detenerse antes de la línea de detención. Cruzarla en rojo pone en grave peligro al resto de usuarios.",
    tip: "Anticípate al semáforo: si está en ámbar y puedes detenerte con seguridad, hazlo.",
  },
  stop: {
    title: "No detenerse en una señal de STOP",
    severity: "eliminatoria",
    explanation: "La señal de STOP obliga a detener por completo el vehículo antes de la línea, aunque no venga nadie.",
    tip: "Para del todo (0 km/h) junto a la línea, mira a ambos lados y sal solo cuando sea seguro.",
  },
  velocidad: {
    title: "Exceso de velocidad",
    severity: "leve",
    explanation: "Se ha superado la velocidad máxima permitida en la vía. En ciudad el límite general es 50 km/h y puede ser menor donde lo indiquen las señales.",
    tip: "Vigila el velocímetro y las señales de límite de velocidad, sobre todo en zonas escolares.",
  },
  sentido_contrario: {
    title: "Circular en sentido contrario",
    severity: "eliminatoria",
    explanation: "En España se circula por la derecha. Circular por el carril contrario provoca riesgo de choque frontal.",
    tip: "Mantén el vehículo en el carril derecho y circula siempre en sentido antihorario en las rotondas.",
  },
  colision_vehiculo: {
    title: "Colisión con otro vehículo",
    severity: "eliminatoria",
    explanation: "Se ha producido un contacto con otro vehículo.",
    tip: "Guarda la distancia de seguridad y observa los retrovisores antes de cada maniobra.",
  },
  atropello: {
    title: "Atropello a un peatón",
    severity: "eliminatoria",
    explanation: "Se ha golpeado a un peatón. Es la falta más grave posible.",
    tip: "Reduce la velocidad cerca de pasos de peatones y prepárate para detenerte.",
  },
  intermitente: {
    title: "No señalizar la maniobra",
    severity: "leve",
    explanation: "Los giros, cambios de dirección y salidas de rotonda deben indicarse con el intermitente con antelación suficiente.",
    tip: "Activa el intermitente (Q / E) unos segundos antes de girar o de salir de la rotonda.",
  },
  acera: {
    title: "Subirse a la acera",
    severity: "deficiente",
    explanation: "El vehículo ha invadido la acera, la isleta o una zona no destinada a la circulación.",
    tip: "Abre más el giro y controla la posición de las ruedas respecto al bordillo.",
  },
  instrucciones: {
    title: "No seguir las indicaciones del examinador",
    severity: "leve",
    explanation: "El vehículo se ha desviado del recorrido indicado por el examinador.",
    tip: "Escucha con atención cada indicación y colócate con antelación en el carril adecuado.",
  },
  ceder_paso: {
    title: "No ceder el paso",
    severity: "eliminatoria",
    explanation: "En una intersección con STOP o Ceda el paso, o al entrar en una rotonda, hay que dejar pasar a los vehículos que tienen prioridad.",
    tip: "Antes de incorporarte, comprueba que ningún vehículo con prioridad se aproxima.",
  },
  ceder_peaton: {
    title: "No ceder el paso a un peatón",
    severity: "eliminatoria",
    explanation: "Los peatones que cruzan por un paso de peatones tienen prioridad.",
    tip: "Al ver un peatón en el paso o a punto de cruzar, detente antes de las franjas.",
  },
  colision_obstaculo: {
    title: "Golpear un obstáculo",
    severity: "deficiente",
    explanation: "El vehículo ha chocado contra un edificio, un vehículo estacionado u otro elemento de la vía.",
    tip: "Circula a velocidad moderada y calcula bien las dimensiones del coche.",
  },
  recorrido_incompleto: {
    title: "Examen no completado",
    severity: "eliminatoria",
    explanation: "El recorrido del examen no se ha terminado.",
    tip: "Completa todas las indicaciones del examinador y estaciona al final.",
  },
  cambio_marcha: {
    title: "Cambio de marcha incorrecto",
    severity: "leve",
    explanation: "Para cambiar de marcha hay que pisar a fondo el embrague, y la marcha atrás solo se engrana con el coche parado.",
    tip: "Pisa el embrague (Shift), cambia de marcha y suelta el embrague de forma progresiva.",
  },
  calado: {
    title: "Calar el motor",
    severity: "leve",
    explanation: "El motor se ha parado: se ha soltado el embrague con pocas revoluciones, con una marcha demasiado larga o al detenerse sin pisar el embrague.",
    tip: "Al arrancar, da un poco de gas (W) mientras sueltas el embrague; al detenerte, pisa el embrague antes de parar.",
  },
  distancia_seguridad: {
    title: "Distancia de seguridad insuficiente",
    severity: "leve",
    explanation: "Has circulado demasiado pegado al vehículo de delante: con menos de un segundo de separación no podrías frenar a tiempo si él frena de golpe.",
    tip: "Deja al menos dos segundos con el coche de delante: cuando pase por un punto fijo, cuenta «mil uno, mil dos» antes de pasar tú.",
  },
  marcha_atras: {
    title: "Marcha atrás incorrecta",
    severity: "leve",
    explanation: "Has circulado marcha atrás demasiado rápido o durante una distancia excesiva. La marcha atrás solo se usa para maniobras cortas y a velocidad de paso.",
    tip: "Ve marcha atrás muy despacio (jugando con el embrague), mirando por la luneta y los espejos, y solo los metros imprescindibles.",
  },
  marcha_inadecuada: {
    title: "Marcha inadecuada",
    severity: "leve",
    explanation: "Has circulado varios segundos con una marcha que no corresponde: el motor iba demasiado revolucionado (marcha corta) o casi calándose (marcha larga a poca velocidad).",
    tip: "Cambia a una marcha más larga hacia las 3.000 rpm y reduce si el motor baja de unas 1.200 rpm. Como guía: 2.ª hasta 20-30 km/h, 3.ª hasta 50, 4.ª y 5.ª en vías rápidas.",
  },
};

/** Reversing check (provisional, outside parking practice): too fast, or too far in one go. */
export const REVERSE_CONFIG = { maxKmh: 10, holdSeconds: 1.5, maxMetres: 25 };

/** Inappropriate gear check (provisional, manual only): rpm outside this band with the clutch released, for this long. */
export const GEAR_CONFIG = { maxRpm: 4500, minRpm: 1100, holdSeconds: 4, cooldown: 25, clutchReleased: 0.3 };

/** Is the manual engine outside the sensible rpm band? Pure helper for the gear check. */
export function gearBandIssue(gear: number, rpm: number, clutch: number): "alta" | "baja" | null {
  if (gear < 1 || clutch > GEAR_CONFIG.clutchReleased) return null;
  if (rpm > GEAR_CONFIG.maxRpm) return "alta";
  if (gear >= 2 && rpm < GEAR_CONFIG.minRpm) return "baja";
  return null;
}

/** Safety distance check (provisional): following closer than this time gap, above this speed, for this long. */
export const FOLLOW_CONFIG = { minGapSeconds: 1, minSpeed: 11, holdSeconds: 3, cooldown: 20 };

export const EVALUATION_CONFIG = {
  /** NO APTO with this many eliminatorias or more */
  maxEliminatorias: 1,
  /** NO APTO with this many deficientes or more */
  maxDeficientes: 2,
  /** NO APTO when both are reached at the same time */
  deficientesConLeves: { deficientes: 1, leves: 5 },
  /** NO APTO with this many leves or more */
  maxLeves: 10,
  /** km/h over the limit before speeding counts */
  speedTolerance: 3,
  speedDeficienteOver: 15,
  speedEliminatoriaOver: 30,
  examTargetSeconds: 300,
  examTargetSecondsRealStreets: 660,
  examMaxSeconds: 600,
  /** Longer routes on real streets (Sant Cugat): about the length of a real practical exam drive. */
  examMaxSecondsRealStreets: 1500,
};

export type EvaluationConfig = typeof EVALUATION_CONFIG;

export interface FaultCounts {
  leve: number;
  deficiente: number;
  eliminatoria: number;
}

export function speedSeverity(overKmh: number, cfg: EvaluationConfig = EVALUATION_CONFIG): Severity {
  if (overKmh > cfg.speedEliminatoriaOver) return "eliminatoria";
  if (overKmh > cfg.speedDeficienteOver) return "deficiente";
  return "leve";
}

export function evaluate(c: FaultCounts, cfg: EvaluationConfig = EVALUATION_CONFIG): { apto: boolean; reason: string } {
  if (c.eliminatoria >= cfg.maxEliminatorias) return { apto: false, reason: "Se ha cometido al menos una falta eliminatoria." };
  if (c.deficiente >= cfg.maxDeficientes) return { apto: false, reason: `Se han acumulado ${c.deficiente} faltas deficientes.` };
  if (c.deficiente >= cfg.deficientesConLeves.deficientes && c.leve >= cfg.deficientesConLeves.leves)
    return { apto: false, reason: "Una falta deficiente junto con cinco o más faltas leves." };
  if (c.leve >= cfg.maxLeves) return { apto: false, reason: `Se han acumulado ${c.leve} faltas leves.` };
  return { apto: true, reason: "No se han superado los límites de faltas." };
}

export type ParkingKind = "linea" | "bateria" | "salida";

/**
 * Parking practice thresholds (PROVISIONAL, not official DGT): moves = forward/reverse movements allowed,
 * seconds = time limit counted from the first movement.
 */
export const PARKING_CONFIG = {
  limits: {
    linea: { moves: 4, seconds: 120 },
    bateria: { moves: 4, seconds: 120 },
    salida: { moves: 3, seconds: 60 },
  } satisfies Record<ParkingKind, { moves: number; seconds: number }>,
  /** Line: furthest the car's side may stay from the kerb (m) and largest angle to it. */
  lineMaxKerbGap: 0.5,
  lineMaxAngleDeg: 8,
  /** Line: the car may poke this far over the kerb-side / lane-side edge of the strip (m). */
  lineKerbSideTolerance: 0.15,
  lineLaneSideTolerance: 0.4,
  /** Bays: largest angle to the bay lines, and how far past the lines the car may stick out (m). */
  bayMaxAngleDeg: 7,
  bayWidthTolerance: 0.1,
  bayDepthTolerance: 0.6,
  /** Bays must be taken in reverse (so the car can later leave forwards). */
  bayReverseRequired: true,
  /** Spots offered per exercise type. */
  spotsPerKind: 4,
};
