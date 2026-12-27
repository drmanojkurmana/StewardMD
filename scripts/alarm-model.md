# Alarm sound model (item 009): how to train it on the Mac

`alarm-listen.js` records labelled clips. The app has no model until these steps are done.

1. Record with the app (flag `smd_alarm_listen`), from equipment that is switched on and not attached to a patient. At least 3 rooms and
   30 clips for each alarm. File names carry the labels: `alarm__device__model__alarm__room__id.wav` (16 kHz, mono, 4 s).
2. Split by ROOM, never by clip: one room is for testing only. If a device was recorded in one room, it cannot be tested yet.
3. Create ML, Sound Classification: one folder for each `device__alarm`, plus a `none` folder with ward noise and other beeps.
4. Write the accuracy table to `vault/reports/Alarm-Accuracy.md`: for each alarm, clips, right, wrong, "not sure" at a confidence of 0.5.
   Alarms that sound the same on two devices are merged to device type or priority.
5. Add the model as `AlarmSounds.mlmodel` to the target of `local-plugins/capacitor-bedside-sensors` (Resources). `alarmStatus` then answers
   `model: true` and the Listen button appears.

Do not use manufacturers' sounds from the internet. If there are too few clips, write "not enough recordings yet" in the report and stop.
