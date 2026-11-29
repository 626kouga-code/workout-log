/**
 * タイマーが終わったときの知らせ（F-22）：振動（対応している端末だけ）と音。
 * ブラウザは、ユーザーが画面を操作するまで音を出させないので、
 * タイマーを始めるボタンを押したときに unlockAlertSound() を呼んで、音を出せる状態にしておく。
 */

let context: AudioContext | null = null;

export function unlockAlertSound(): void {
  try {
    if (typeof AudioContext === "undefined") return;
    context ??= new AudioContext();
    void context.resume();
  } catch {
    // 音が出せない環境では振動と表示だけにする
  }
}

export function playAlert(): void {
  try {
    navigator.vibrate?.([300, 150, 300]);
  } catch {
    // 振動できない端末
  }
  if (!context) return;
  try {
    // 「ピッ・ピッ・ピッ」と 3 回鳴らす
    const start = context.currentTime;
    for (let i = 0; i < 3; i++) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 880;
      gain.gain.value = 0.2;
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start + i * 0.3);
      oscillator.stop(start + i * 0.3 + 0.15);
    }
  } catch {
    // 音が出せなくても、画面の表示で分かる
  }
}
