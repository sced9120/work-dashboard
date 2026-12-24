import type { Provider } from '../../shared/types'

/** 서비스별 이름·키 발급처·키 생김새 · 모델 목록 · 가격 문서 */
export const PROVIDERS: Record<
  Provider,
  { label: string; keyUrl: string; keyHint: string; placeholder: string; modelsUrl: string; pricingUrl: string }
> = {
  gemini: {
    label: 'Google Gemini',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyHint: 'Google AI Studio(aistudio.google.com/apikey)에서 무료로 키를 만들 수 있습니다.',
    placeholder: 'AIza…',
    modelsUrl: 'https://ai.google.dev/gemini-api/docs/models',
    pricingUrl: 'https://ai.google.dev/gemini-api/docs/pricing'
  },
  openai: {
    label: 'OpenAI',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyHint: 'platform.openai.com/api-keys 에서 키를 만들 수 있습니다. 사용량만큼 과금됩니다.',
    placeholder: 'sk-…',
    modelsUrl: 'https://developers.openai.com/api/docs/models',
    pricingUrl: 'https://developers.openai.com/api/docs/pricing'
  },
  claude: {
    label: 'Claude (Anthropic)',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyHint:
      'console.anthropic.com/settings/keys 에서 키를 만들 수 있습니다. 사용량만큼 과금됩니다.',
    placeholder: 'sk-ant-…',
    modelsUrl: 'https://platform.claude.com/docs/en/models/overview',
    pricingUrl: 'https://platform.claude.com/docs/en/about-claude/pricing'
  },
  exaone: {
    label: 'K-EXAONE (LG)',
    keyUrl: 'https://docs.exaone.ai/',
    keyHint:
      'LG AI연구원 EXAONE API Platform(docs.exaone.ai)에서 [API Key 발급하기] 로 무료로 키를 만들 수 있습니다. 글만 읽습니다 — 사진 · 스캔 PDF 를 읽는 기능(문서 스캔 · 폴더째 정리)은 Gemini · OpenAI 로 합니다. 1초에 한 번 · 1분에 60번까지 부를 수 있습니다.',
    placeholder: 'EXAONE API 키',
    modelsUrl: 'https://docs.exaone.ai/ko/docs/models',
    pricingUrl: 'https://docs.exaone.ai/ko/docs/rate-limits'
  }
}
