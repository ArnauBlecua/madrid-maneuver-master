// Mouse look offsets (first person: head turn; third person: orbit around the car) (radians). Written by pointer handlers, read by the camera rig.
export const look = {
  yaw: 0,
  pitch: 0,
  dragging: false,
};

export const LOOK = {
  YAW_SENS: 0.005,
  PITCH_SENS: 0.004,
  MAX_YAW: 2.3,
  MAX_YAW_THIRD: Math.PI, // third person can orbit all the way round
  MIN_PITCH_THIRD: -0.25,
  MAX_PITCH_THIRD: 0.6,
  MIN_PITCH: -0.6,
  MAX_PITCH: 0.45,
  RETURN: 3, // spring-back rate when the mouse is released
};
