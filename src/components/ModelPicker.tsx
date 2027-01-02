import { useEffect, useMemo, useState } from 'react'
import type {
  AiFeature,
  LocalSettings,
  ModelChoice,
  Provider
} from '../../shared/types'
import { AUTO_MODELS, addModel, isAutoModel, modelsFor } from '../../shared/types'
import { geminiApiReady, geminiReady } from '../../shared/gemini'
import { defaultModelOf, filesViaSub, keyReady, savedChoice, subOn, subTakesFiles, withChoice } from '../../shared/subscription'
import { LOCAL_SAVED, useGeminiSubModels, subListOf } from '../lib/subModels'

interface Props {
  feature: AiFeature
  /** 짧은 라벨. 없으면 "이 기능에 쓸 모델" */
  label?: string
  /** 값이 바뀔 때 호출. 화면에서 곧바로 반영하고 싶을 때 쓴다. */
  onChange?: (choice: ModelChoice) => void
  /** 지금 이 기능에 쓸 모델(호출 시 그대로 넘기면 된다). 준비 전엔 null. */
  onReady?: (choice: ModelChoice | null) => void
}

const PROVIDER_LABEL: Record<Provider, string> = {
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  claude: 'Claude (Anthropic)',
  exaone: 'K-EXAONE (LG)'
}

const anyApiKey = (s: LocalSettings): boolean => geminiApiReady(s) || !!s.openai_key?.trim() || !!s.claude_key?.trim()
/** 폴더째 정리는 키가 하나라도 있으면 구독을 켰어도 API 키와 API 모델만 본다. 키가 없을 때만 켜 둔 구독으로 (3.9.16~ 셋 다) */
const apiOnly = (s: LocalSettings | null, feature: AiFeature): boolean => feature === 'batch' && !(s && filesViaSub(s, anyApiKey(s)))

/** 서비스에 키가 있는지 */
function hasKey(s: LocalSettings, p: Provider, feature: AiFeature): boolean {
  if (feature === 'batch' && !apiOnly(s, feature)) return subTakesFiles(p) && subOn(s, p)
  if (apiOnly(s, feature)) return p === 'openai' ? !!s.openai_key?.trim() : p === 'claude' ? !!s.claude_key?.trim() : p === 'gemini' && geminiApiReady(s)
  if (p === 'openai') return keyReady(s, 'openai')
  if (p === 'claude') return keyReady(s, 'claude')
  if (p === 'exaone') return !!s.exaone_key
  return geminiReady(s)
}

const ORDER: Provider[] = ['gemini', 'openai', 'claude', 'exaone']

/** 업무 도우미에서만 보이는 자동 모델 — 질문에 맞춰 작은 모델 · 큰 모델을 알아서 고른다 */
const AUTO_LABEL: Partial<Record<Provider, string>> = { openai: 'GPT 자동', gemini: 'Gemini 자동' }
const AUTO_TIP = '쉬운 질문은 작은 모델로, 어려운 일은 큰 모델로 알아서 고릅니다'

/**
 * 이 기능에 쓸 (서비스·모델). 저장된 선택이 있으면 그것, 없으면 전역 기본.
 * 그 서비스의 키가 없으면(키를 지웠거나 다른 서비스만 쓰는 경우) 키가 있는 서비스의 기본 모델로.
 */
/** 사진 · PDF 를 읽어야 하는 기능 — 글만 읽는 K-EXAONE 은 고를 수 없다 */
const TEXT_ONLY: Provider[] = ['exaone']
const canUse = (feature: AiFeature, p: Provider): boolean => feature !== 'batch' || !TEXT_ONLY.includes(p)

function initialChoice(s: LocalSettings, feature: AiFeature): ModelChoice {
  const api = apiOnly(s, feature)
  const has = (p: Provider): boolean => hasKey(s, p, feature)
  const saved = savedChoice(s, feature, api)
  if (saved && has(saved.provider)) return saved
  const wanted = saved?.provider ?? s.provider
  const p = has(wanted) ? wanted : has(s.provider) ? s.provider : (ORDER.find(has) ?? wanted)
  return { provider: p, model: defaultModelOf(s, p, api), ...(!api && subOn(s, p) ? { sub: true } : {}) }
}

const OPT_SEP = '⦙' // 사용자가 모델 이름에 안 쓸 만한 구분자

/**
 * AI 기능별 서비스·모델 고르개.
 * 저장된 API 키가 있는 서비스만 활성화된다.
 * 선택은 이 PC 설정에 저장돼 다음에도 이어진다.
 */
export default function ModelPicker({
  feature,
  label = '이 기능에 쓸 모델',
  onChange,
  onReady
}: Props): JSX.Element {
  const [settings, setSettings] = useState<LocalSettings | null>(null)
  const [choice, setChoice] = useState<ModelChoice | null>(null)
  const [customOpen, setCustomOpen] = useState(false)
  const [custom, setCustom] = useState('')

  /** 이 서비스를 구독으로 쓰는가 — 그러면 구독에서 쓸 수 있는 모델만 보인다 */
  const viaSub = (p: Provider): boolean => !apiOnly(settings, feature) && subOn(settings, p)
  const geminiSub = useGeminiSubModels(viaSub('gemini'))

  useEffect(() => {
    const read = async (): Promise<void> => {
      const s = await window.api.local.load()
      setSettings(s)
      const c = initialChoice(s, feature)
      setChoice(c)
      onReady?.(c)
    }
    void read()
    // 열어 둔 화면도 설정에서 구독 · 모델을 바꾸면 따라간다
    const again = (): void => void read()
    window.addEventListener(LOCAL_SAVED, again)
    return () => window.removeEventListener(LOCAL_SAVED, again)
    // feature 은 마운트당 한 번만 읽는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feature])

  const availableProviders = useMemo<Provider[]>(() => {
    if (!settings) return []
    return ORDER.filter((p) => hasKey(settings, p, feature) && canUse(feature, p))
  }, [settings, feature])

  const applyChoice = async (
    next: ModelChoice,
    lists?: { custom: LocalSettings['custom_models']; hidden: LocalSettings['hidden_models'] }
  ): Promise<void> => {
    if (!settings) return
    setChoice(next)
    onChange?.(next)
    onReady?.(next)
    // 다른 화면에서 그 사이 바뀌었을 수 있으니, 저장 직전 최신값 위에 얹는다.
    const latest = await window.api.local.load()
    const merged = withChoice<LocalSettings>(
      { ...latest, custom_models: lists?.custom ?? latest.custom_models, hidden_models: lists?.hidden ?? latest.hidden_models },
      feature,
      next
    )
    setSettings(merged)
    await window.api.local.save(merged)
  }

  const mark = (c: ModelChoice): ModelChoice => ({ provider: c.provider, model: c.model, ...(viaSub(c.provider) ? { sub: true } : {}) })
  const listOf = (p: Provider): string[] =>
    (viaSub(p) ? subListOf(p, geminiSub) : null) ?? modelsFor(p, settings?.custom_models, settings?.hidden_models)

  const onSelectChange = (raw: string): void => {
    if (!settings) return
    if (raw === '__custom__') {
      setCustomOpen(true)
      setCustom(choice?.model ?? '')
      return
    }
    const [provider, model] = raw.split(OPT_SEP) as [Provider, string]
    if (!provider || !model) return
    setCustomOpen(false)
    void applyChoice(mark({ provider, model }))
  }

  /** 직접 입력한 모델은 목록에도 넣어 둔다. 다음부터는 드롭다운에서 바로 고른다. */
  const commitCustom = (): void => {
    const m = custom.trim()
    if (!m || !choice || !settings) return
    // 구독에서만 통하는 이름일 수 있어 API 용 목록에는 넣지 않는다 (Codex 는 API 와 같은 목록을 쓴다)
    if (viaSub(choice.provider) && subListOf(choice.provider, geminiSub)) {
      void applyChoice(mark({ provider: choice.provider, model: m }))
      setCustomOpen(false)
      return
    }
    const nextLists = addModel(
      { custom: settings.custom_models ?? {}, hidden: settings.hidden_models ?? {} },
      choice.provider,
      m
    )
    setSettings({ ...settings, custom_models: nextLists.custom, hidden_models: nextLists.hidden })
    void applyChoice(mark({ provider: choice.provider, model: m }), nextLists)
    setCustomOpen(false)
  }

  if (!settings || !choice) return <div className="model-picker muted small">모델 정보 불러오는 중…</div>

  if (availableProviders.length === 0) {
    return (
      <div className="note note-warn model-picker">
        설정에 등록된 API 키가 없습니다. 먼저 [설정]에서 서비스 하나의 키를 넣어 주세요.
      </div>
    )
  }

  const selectValue = `${choice.provider}${OPT_SEP}${choice.model}`
  // 현재 모델이 목록에 없으면 select 에 표시할 임시 옵션을 넣어 준다.
  const extraOption =
    !listOf(choice.provider).includes(choice.model) &&
    !(feature === 'chat' && isAutoModel(choice.model))
      ? choice.model
      : null

  return (
    <div className="model-picker">
      <label className="model-picker-label">{label}</label>
      <div className="model-picker-row">
        <select
          className="model-picker-select"
          value={customOpen ? '__custom__' : selectValue}
          onChange={(e) => onSelectChange(e.target.value)}
        >
          {/* 키를 넣은 서비스의 모델만 보인다 */}
          {availableProviders.map((p) => {
            return (
              <optgroup key={p} label={viaSub(p) ? `${PROVIDER_LABEL[p]} · 구독` : PROVIDER_LABEL[p]}>
                {feature === 'chat' && (p === 'openai' || p === 'gemini') && !viaSub(p) && (
                  <option value={`${p}${OPT_SEP}${AUTO_MODELS[p]}`} title={AUTO_TIP}>
                    {AUTO_LABEL[p]}
                  </option>
                )}
                {listOf(p).map((m) => (
                  <option key={m} value={`${p}${OPT_SEP}${m}`}>
                    {m}
                  </option>
                ))}
                {extraOption && p === choice.provider && (
                  <option value={`${p}${OPT_SEP}${extraOption}`}>{extraOption} (직접 입력)</option>
                )}
              </optgroup>
            )
          })}
          <option value="__custom__">다른 모델 이름 직접 입력…</option>
        </select>
      </div>

      {customOpen && (
        <div className="model-picker-row" style={{ marginTop: 6 }}>
          <select
            className="model-picker-provider"
            value={choice.provider}
            onChange={(e) => setChoice({ ...choice, provider: e.target.value as Provider })}
          >
            {availableProviders.map((p) => (
              <option key={p} value={p}>
                {PROVIDER_LABEL[p]}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitCustom()
            }}
            placeholder="예: gpt-6.2-sol · claude-opus-5-6 · gemini-3.8-flash"
            className="model-picker-input"
          />
          <button className="btn btn-sm btn-primary" onClick={commitCustom} disabled={!custom.trim()}>
            적용
          </button>
          <button className="btn btn-sm btn-ghost" onClick={() => setCustomOpen(false)}>
            취소
          </button>
        </div>
      )}
    </div>
  )
}
