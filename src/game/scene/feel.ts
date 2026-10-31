// Vehicle "feel" shared by the scene and the sound: accelerations measured from the simulated car,
// smoothed into body pitch / roll. Written once per frame by <VehicleFeel/>, read by camera, car body and audio.
export const feel = {
  /** m/s², positive when speeding up */
  longAcc: 0,
  /** m/s², positive when turning left (centripetal) */
  latAcc: 0,
  /** body pitch (rad): nose dives under braking (positive = nose down) */
  pitch: 0,
  /** body roll (rad): leans to the outside of the turn */
  roll: 0,
  /** yaw rate rad/s */
  yawRate: 0,
  /** sudden speed loss this frame (m/s), for crash sounds */
  impact: 0,
};

export const FEEL = {
  PITCH_PER_MS2: 0.006, // rad of pitch per m/s² of longitudinal acceleration
  ROLL_PER_MS2: 0.009, // rad of roll per m/s² of lateral acceleration
  MAX_PITCH: 0.05,
  MAX_ROLL: 0.07,
  SPRING: 7, // how quickly the body settles (1/s)
};
