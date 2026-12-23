import { describe, expect, it } from 'vitest';
import { normalizeNickname, validateNickname } from '../../src/domain/nickname';

describe('nickname: 정규화', () => {
  it('제어문자를 제거하고 앞뒤 공백을 지운다', () => {
    expect(normalizeNickname('  초록\u0001고래\u007f  ')).toBe('초록고래');
  });
});

describe('nickname: 검증', () => {
  it('1자와 11자는 거부한다', () => {
    expect(validateNickname('가').ok).toBe(false);
    expect(validateNickname('가나다라마바사아자차카타').ok).toBe(false);
  });

  it('2자와 10자는 통과한다', () => {
    expect(validateNickname('가나')).toEqual({ ok: true, value: '가나' });
    expect(validateNickname('가나다라마바사아자차')).toEqual({
      ok: true,
      value: '가나다라마바사아자차',
    });
  });

  it('앞뒤 공백을 제거한 값을 돌려준다', () => {
    expect(validateNickname('  초록고래  ')).toEqual({ ok: true, value: '초록고래' });
  });

  it('제어문자는 제거 후 길이를 다시 센다', () => {
    expect(validateNickname('초\u0007록\u0000')).toEqual({ ok: true, value: '초록' });
    expect(validateNickname('초\u0007').ok).toBe(false);
  });

  it('같은 글자를 4번 넘게 이어 쓰면 거부한다', () => {
    expect(validateNickname('ㅋㅋㅋㅋ').ok).toBe(false);
    expect(validateNickname('!!!!').ok).toBe(false);
    expect(validateNickname('ㅋㅋㅋ').ok).toBe(true);
  });

  it('기호만으로는 만들 수 없다', () => {
    expect(validateNickname('!@#$').ok).toBe(false);
    expect(validateNickname('공부12').ok).toBe(true);
  });

  it('금칙어가 들어가면 거부한다', () => {
    expect(validateNickname('시발아').ok).toBe(false);
    expect(validateNickname('f u c k').ok).toBe(false);
  });

  it('영문·숫자·한글·이모지를 글자로 센다', () => {
    expect(validateNickname('study25').ok).toBe(true);
    expect(validateNickname('📚공부').ok).toBe(true);
    expect(validateNickname('📚').ok).toBe(false);
  });
});
