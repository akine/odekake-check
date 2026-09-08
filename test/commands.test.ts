import { describe, it, expect } from 'vitest';
import { classifyText } from '../src/utils/commands';

describe('classifyText', () => {
  it('リッチメニューの旧ラベルを取りこぼさない', () => {
    // ここが壊れると報告そのものが死ぬ
    expect(classifyText('外出')).toEqual({ kind: 'report', action: 'went_out' });
    expect(classifyText('外に出た')).toEqual({ kind: 'report', action: 'went_out' });
    expect(classifyText('在宅')).toEqual({ kind: 'report', action: 'stayed_home' });
    expect(classifyText('家で元気')).toEqual({ kind: 'report', action: 'stayed_home' });
  });

  it('リッチメニューの飾り（絵文字・！）が付いていても一致する', () => {
    // 本番のリッチメニューが実際に送っていた文字列。
    // 完全一致で見ていたせいで、ずっと報告が届いていなかった。
    expect(classifyText('外に出た！🌸')).toEqual({ kind: 'report', action: 'went_out' });
    expect(classifyText('家で元気！🏠')).toEqual({
      kind: 'report',
      action: 'stayed_home',
    });
    expect(classifyText('おでかけ 🚶')).toEqual({ kind: 'report', action: 'went_out' });
    expect(classifyText('どう？ 👀')).toEqual({ kind: 'status' });
  });

  it('「元気」を含む在宅ラベルが「相手のようす」に化けない', () => {
    expect(classifyText('家で元気')).toEqual({ kind: 'report', action: 'stayed_home' });
    expect(classifyText('家で元気！🏠')).toEqual({
      kind: 'report',
      action: 'stayed_home',
    });
    // 「元気」単体は報告とも問い合わせとも読めるので、どちらにも倒さない
    expect(classifyText('元気？')).toEqual({ kind: 'unknown' });
  });

  it('新しい言い方も通る', () => {
    expect(classifyText('おでかけ')).toEqual({ kind: 'report', action: 'went_out' });
    expect(classifyText('おうち')).toEqual({ kind: 'report', action: 'stayed_home' });
  });

  it('「どう？」は全角・半角・空白ゆれを吸収する', () => {
    expect(classifyText('どう？')).toEqual({ kind: 'status' });
    expect(classifyText('どう?')).toEqual({ kind: 'status' });
    expect(classifyText('今日 どう？')).toEqual({ kind: 'status' });
    expect(classifyText(' 様子 ')).toEqual({ kind: 'status' });
  });

  it('「ペア登録」はコード入力ではなくコード発行', () => {
    // 接頭辞「ペア」に食われて「登録」をコードとして扱ってしまうバグの回帰テスト
    expect(classifyText('ペア登録')).toEqual({ kind: 'pair_request' });
    expect(classifyText('ペア')).toEqual({ kind: 'pair_request' });
    expect(classifyText('家族登録')).toEqual({ kind: 'pair_request' });
  });

  it('コード入力は接頭辞を落として大文字にする', () => {
    expect(classifyText('ペア abc23xyz')).toEqual({
      kind: 'pair_submit',
      code: 'ABC23XYZ',
    });
    expect(classifyText('見守り ABC23XYZ')).toEqual({
      kind: 'pair_submit',
      code: 'ABC23XYZ',
    });
    expect(classifyText('ペアABC23XYZ')).toEqual({
      kind: 'pair_submit',
      code: 'ABC23XYZ',
    });
    // コピペで記号が混ざっても拾う
    expect(classifyText('ペア 「ABC23XYZ」')).toEqual({
      kind: 'pair_submit',
      code: 'ABC23XYZ',
    });
  });

  it('知らない言葉は unknown', () => {
    expect(classifyText('おはよう')).toEqual({ kind: 'unknown' });
    expect(classifyText('')).toEqual({ kind: 'unknown' });
  });
});
