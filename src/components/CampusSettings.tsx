import { useState } from 'react'
import { campusAt, useCampus } from '../lib/campus'
import { useToast } from '../lib/toast'

interface Props {
  /** 창을 닫아도 남고, 컴퓨터를 켤 때 함께 켜지는가 */
  alwaysOn: boolean
  onAlwaysOn: () => Promise<void>
}

/** [설정 → 학교 서버] 캠퍼스뷰에서 복사한 연결 글자를 붙여 넣어 연결한다 */
export default function CampusSettings({ alwaysOn, onAlwaysOn }: Props): JSX.Element {
  const toast = useToast()
  const c = useCampus()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const connect = async (): Promise<void> => {
    if (busy || !text.trim()) return
    setBusy(true)
    setErr('')
    const r = await window.api.campus.connect(text)
    setBusy(false)
    if (!r.ok) return setErr(r.error)
    setText('')
    toast(`${r.data.name || '학교'} 선생님 계정으로 연결했습니다.`, 'ok')
  }

  const disconnect = async (): Promise<void> => {
    if (!window.confirm('학교 서버 연결을 끊을까요?\n이 PC에 받아 둔 학교 기한 알림도 지워집니다. 서버의 내용은 그대로입니다.')) return
    const r = await window.api.campus.disconnect()
    toast(r.told ? '연결을 끊었습니다.' : '이 PC에서는 끊었습니다. 서버에 닿지 않아, 캠퍼스뷰의 「연결한 PC」 목록에서도 지워 주세요.', r.told ? 'ok' : 'err')
  }

  return (
    <div className="card campus-set">
      <div className="card-title">
        <span>학교 서버 연결 (캠퍼스뷰)</span>
        {c.connected && <span className={`badge ${c.error ? 'badge-warn' : 'badge-accent'}`}>{c.error ? '지금은 닿지 않음' : '연결됨'}</span>}
      </div>
      <p className="small muted">학교에서 캠퍼스뷰를 쓰면, 동료 선생님이 보낸 기한 알림을 오르빗에서 받고 연수 이수증도 낼 수 있습니다. 오르빗의 업무와 학생 자료는 학교 서버로 보내지 않습니다.</p>

      {c.connected ? (
        <>
          <div className="item">
            <div className="item-title">{c.name ? `${c.name} 선생님` : '이름을 받는 중'}</div>
            <div className="item-meta">
              {c.server} · 마지막으로 받은 때 {campusAt(c.at)}
            </div>
          </div>
          {c.error && <div className="note note-warn">{c.error}{c.at > 0 && ' 다시 닿을 때까지 마지막으로 받은 내용을 보여 드립니다.'}</div>}
          {!alwaysOn && (
            <div className="note note-warn campus-on">
              <span>오르빗이 꺼져 있으면 알림이 오지 않습니다. 컴퓨터를 켤 때 함께 켜지고, 창을 닫아도 시계 옆에 남게 할 수 있습니다.</span>
              <button className="btn btn-sm btn-primary" onClick={() => void onAlwaysOn()}>
                항상 켜 두기
              </button>
            </div>
          )}
          <div className="row row-end">
            <button className="btn btn-ghost" onClick={() => void disconnect()}>
              연결 끊기
            </button>
            <button className="btn" onClick={() => void window.api.campus.refresh()}>
              지금 새로 받기
            </button>
          </div>
        </>
      ) : (
        <>
          {c.error && <div className="note note-warn">{c.error}</div>}
          <ol className="campus-steps">
            <li>학교에서 캠퍼스뷰를 열고 <b>교직원 로그인</b>을 합니다.</li>
            <li>홈 화면의 <b>[알림 프로그램 받기]</b> 에서 <b>업무데스크 오르빗</b>을 고르고 연결 글자를 <b>[복사]</b> 합니다.</li>
            <li>아래 칸에 붙여 넣고 <b>[연결]</b> 을 누릅니다. 번호는 10분 동안 한 번만 쓸 수 있습니다.</li>
          </ol>
          <div className="row campus-connect">
            <input
              type="text"
              value={text}
              placeholder="http://192.168.0.10:8766#ABCD2345"
              aria-label="캠퍼스뷰 연결 글자"
              spellCheck={false}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void connect()}
            />
            <button className="btn btn-primary" disabled={busy || !text.trim()} onClick={() => void connect()}>
              {busy ? '연결하는 중…' : '연결'}
            </button>
          </div>
          {err && <div className="note note-warn" role="alert">{err}</div>}
          <p className="small muted">캠퍼스뷰의 알림 프로그램(CampusTray)도 켜 두면 같은 알림이 두 번 옵니다. 하나만 쓰세요.</p>
        </>
      )}
    </div>
  )
}
