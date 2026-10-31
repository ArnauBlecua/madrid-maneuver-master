// First-person mouse look offsets (radians). Written by pointer handlers, read by the camera rig.
export const look = {
  yaw: 0,
  pitch: 0,
  dragging: false,
};

export const LOOK = {
  YAW_SENS: 0.005,
  PITCH_SENS: 0.004,
  MAX_YAW: 2.3,
  MIN_PITCH: -0.6,
  MAX_PITCH: 0.45,
  RETURN: 3, // spring-back rate when the mouse is released
};
