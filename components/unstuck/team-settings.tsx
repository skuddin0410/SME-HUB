"use client";

import { Radio } from "@/components/zip/settings-ui";

/** Update 77: the Get unstuck rules the team can change. */
export function UnstuckSettingsBody() {
  return (
    <div className="setgrid" style={{ marginTop: 16 }}>
      <div className="card">
        <h2>Free owner calls a month</h2>
        <p className="muted small">How many owner calls each member can book in a calendar month. 0 pauses new bookings; calls already booked stay.</p>
        <Radio path="freeCalls" label="Free owner calls a month" opts={[["0", "0 (paused)"], ["1", "1"], ["2", "2"], ["3", "3"], ["5", "5"]]} />
      </div>
    </div>
  );
}
