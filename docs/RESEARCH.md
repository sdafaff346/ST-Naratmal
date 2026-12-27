# 번역 규칙의 근거

나랏말의 언어 규칙(`src/knowledge.js`)과 번역 검사(`src/engine.js`), 기억(`src/memory.js`)을 만들 때 본 자료예요. 관련 논문 전부는 아니에요.
얼마나 읽었는지 나눠 적었어요. 논문은 규칙의 근거이고, 나랏말의 번역 품질을 재어 본 결과는 아니에요.

## 본문을 읽은 자료

| 자료 | 나랏말에 넣은 것 |
|---|---|
| [김정우 2012, 현대 국어 번역문의 실태](https://www.korean.go.kr/nkview/nklife/2012_1/22_0104.pdf) | 그/그녀/그것·것·때문·-에 의해·-고 있다 남용 막기, 짧은 부정(안/못), -시-, 줄표 정리 |
| [김순영 2012, 영한 번역에 나타난 번역투 문장](https://www.korean.go.kr/nkview/nklife/2012_1/22_0105.pdf) | have·too~to·수동태·전치사 풀어 옮기기, ‘들’은 필요할 때만, 일부러 낯선 표현은 살리기 |
| [김한식 2012, 일한 번역에 나타난 번역투 문장](https://www.korean.go.kr/nkview/nklife/2012_1/22_0106.pdf) | 일본어 쉼표와 「」 옮겨 오지 않기, 愛人처럼 한자는 같고 뜻이 다른 말 |
| [김진아 2012, 중한 문학 번역에 나타난 번역투 문장](https://www.korean.go.kr/nkview/nklife/2012_1/22_0107.pdf) | 매끄러움 때문에 정보나 작가의 의도를 빼지 않기 |
| [이윤옥(Yoonok Lee) 2022, 한국어 자막의 역할어](https://kindai.repo.nii.ac.jp/records/22890) | 俺/僕/私의 인물 정보를 말끝과 어휘로 되살리기, 일본어와 한국어 높임법 차이 |
| [Nagato & Matsuzaki, WMT 2025](https://aclanthology.org/2025.wmt-1.10/) | ね·よ·ぞ·ぜ·わ의 역할, 공손함 단계 |
| [Noh et al., MELT, WMT 2026](https://aclanthology.org/2026.wmt-main.25/) | 번역투를 찾아 고치고, 검사에 떨어지면 되돌리기(‘한 번 더 다듬기’) |

### 결과 부분을 골라 읽은 자료 (0.4.0에서 더함)

| 나라 | 자료 | 나랏말에 넣은 것 |
|---|---|---|
| 영어권 | [문학 번역 다듬기 연구](https://arxiv.org/abs/2605.13368) | 오류 목록을 주는 것보다 “전체를 더 낫게”가 안정적이라 ‘한 번 더 다듬기’ 지시문을 바꿈 |
| 영어권 | [대화 번역이 통했는지 재기](https://arxiv.org/abs/2609.19885) | 장면 정보와 문화에 맞춘 지시가 도움이 됨. 한국어가 가장 어려웠고 말높이와 감정 말끝이 약점 → ‘말높이 이어 가기’ |
| 영어권 | [RASTA](https://arxiv.org/abs/2507.00216) | 모델이 공손함을 중간으로 뭉개는 버릇 막기 |
| 영어권 | [독자가 읽은 AI 소설 번역](https://arxiv.org/abs/2606.26040) | 대화, 낱말 고르기, 책 안에서 들쭉날쭉한 품질이 약점. 자동 점수는 독자의 선호를 못 맞힘 |
| 한국 | [김현웅·이상빈 2025](https://doi.org/10.15749/jts.2025.26.3.005) | 역할·목표·맥락을 준 지시문은 오류를 줄이지 못했고 과잉번역이 늘었음 → 더하지 말라는 규칙과 검사 |
| 한국 | [이창수 2024](https://doi.org/10.15749/jts.2024.25.2.001) | 챗GPT도 사람보다 오류가 많음. 직접 고칠 수 있게 메시지 아래에 펼친 문단 짝 유지 |
| 한국 | [한영 담화 번역 시험 자료, COLING 2025](https://aclanthology.org/2025.coling-main.110/) | 앞뒤 문맥으로 생략된 말 찾기, 돌려 말한 것은 풀어 쓰지 않기 |
| 한국 | [KoNeoBench 2026](https://aclanthology.org/2026.findings-emnlp.1802/) | 줄이고 섞은 새말은 원래 말부터 되살리기 |
| 한국 | [한국어 화용 능력 평가 2024](https://aclanthology.org/2024.paclic-1.25/) | 길게 생각시키면 글자 그대로 읽는 경향 → 장면 풀이를 짧게 제한 |
| 한국 | [영한 문학 번역 평가](https://arxiv.org/abs/2412.01340) | 존댓말 오류는 모델 스스로 거의 못 알아챔 → 앞에서 정한 말높이를 넘겨 줌 |
| 한국어 (독일 연구) | [한국어 높임 자동 번역 2026](https://aclanthology.org/2026.iaai-1.3/) | 번역 전용 모델의 지나친 존댓말 → 애매할 때 해요체로 도망가지 않기 |
| 중국 | [CIBuzzBench](https://arxiv.org/abs/2609.21722), [돌려 말하는 중국어 댓글](https://arxiv.org/abs/2609.04384) | 소리 장난은 소리 내어 읽어 원말 찾기, 놀림·불평·자랑·거절 가운데 무엇인지 정하기 |
| 일본 | [생략된 항을 되살려야 하나, NLP2026](https://www.anlp.jp/proceedings/annual_meeting/2026/pdf_dir/C9-20.pdf) (초록과 앞부분) | 주어가 확실하지 않으면 지어내지 말고 드러나지 않는 문장 고르기 |

## 초록만 읽은 자료

| 자료 | 나랏말에 넣은 것 |
|---|---|
| [SlangDIT](https://arxiv.org/abs/2505.14181) | 슬랭을 찾고 → 뜻을 풀고 → 옮기기(‘속뜻 풀이’) |
| [NEO-BENCH](https://arxiv.org/abs/2402.12261), [CSM-MTBench](https://arxiv.org/abs/2601.22931) | 신조어·SNS 말 따로 살피기 |
| [IdiomKB](https://arxiv.org/abs/2308.13961), [Chengyu-Bench](https://arxiv.org/abs/2506.18105) | 관용구와 성어는 뜻으로 옮기기 |
| [Karpinska & Iyyer](https://arxiv.org/abs/2304.03245), [Context-aware prompts](https://arxiv.org/abs/2311.11976) | 문장별이 아니라 글 전체와 앞 대화를 함께 읽기 |
| [Zero-pronoun survey](https://arxiv.org/abs/2305.10196), [Li et al.](https://arxiv.org/abs/2605.31056) | 생략된 주어·목적어를 먼저 찾기 |
| [DITING](https://arxiv.org/abs/2510.09116) | 웹소설의 용어·시제·대명사·문화 표현 |
| [Lost in Literalism](https://arxiv.org/abs/2503.04369) | 직역투 줄이기 |
| [CAMT](https://arxiv.org/abs/2305.14328), [CanMT](https://arxiv.org/abs/2604.24361) | 문화 요소를 알아보고 옮김에 실제로 반영하기 |
| [2408.03150](https://arxiv.org/abs/2408.03150), [2606.10113](https://arxiv.org/abs/2606.10113), [2507.23319](https://arxiv.org/abs/2507.23319), [2505.15297](https://arxiv.org/abs/2505.15297) | 감정·욕설의 세기를 순하게 바꾸지 않기 |
| [LoCar](https://arxiv.org/abs/2605.21086), [KITE](https://arxiv.org/abs/2510.15558) | 한국어 존댓말을 상대별로 고정하기 |
| [DiPMT](https://arxiv.org/abs/2302.07856), [CoD](https://arxiv.org/abs/2305.06575), [2411.08348](https://arxiv.org/abs/2411.08348) | 글에 나온 낱말만 골라 사전 힌트 주기 |
| 김도훈 2009, 오경순 2014, 성윤아·장명선 2012, 정경숙 2012, 김나정 2007 | 대명사·복수·무생물 주어, 일본어 수동·사역, ね/よ, ‘-네’의 뜻 |
| [Adaptive MT](https://arxiv.org/abs/2301.13294), [Contextual Refinement](https://arxiv.org/abs/2310.14855), [사람이 표시한 오류로 고치기](https://arxiv.org/abs/2406.02267) | 사람이 고친 번역을 예로 보여 주기 → ‘내가 고친 번역에서 배우기’ |
| [DelTA](https://arxiv.org/abs/2410.08143), [Loong](https://arxiv.org/abs/2605.30274), [TransGraph](https://arxiv.org/abs/2511.07230) | 앞에서 정한 것을 기억해 넘기되 필요한 것만 골라 보내기 |
| [STAR](https://arxiv.org/abs/2608.27161), [Word Alignment as Preference](https://arxiv.org/abs/2405.09223), [Doc2FRC](https://arxiv.org/abs/2609.12674) | 빠진 줄과 되풀이 검사, 안 되면 나눠서 옮기기 |
| [MAPS](https://arxiv.org/abs/2305.04118), [TransAgents](https://arxiv.org/abs/2405.11804), [Ch2Ch](https://arxiv.org/abs/2407.08978) | 옮기기 전에 짧게 살피기, 장 단위로 읽기 |
| [일중 관형절 번역](https://arxiv.org/abs/2303.15587), [홍루몽 중일 번역](https://arxiv.org/abs/2607.20241) | 일본어 긴 수식절의 관계 풀기, 문화 표현은 가장 센 모델도 약함 |
| [일본어 방언](https://arxiv.org/abs/2606.25436), [한국어 방언 번역](https://arxiv.org/abs/2511.06680), [MIDAS 관용구](https://arxiv.org/abs/2505.16216) | 방언은 표준말 뜻부터, 관용구는 문맥으로 |
| [CodeMixQA](https://arxiv.org/abs/2601.07153), [Code-switching anchoring](https://arxiv.org/abs/2606.19668) | 섞인 글은 문법을 이끄는 언어부터 찾기 |
| [최나리 2025](https://www.earticle.net/Article/A477268), [유석 2025](https://www.earticle.net/Article/A468459), [곽은주 외 2025](https://www.earticle.net/Article/A465373) | 뜻은 지켜도 문체는 갈라짐, 관용구를 직역과 뜻풀이로 두 번 쓰지 않기, 언어마다 다른 지시문 |

## 검색 요약만 본 자료

본문을 확인하지 못해서 다른 자료와 겹치는 내용만 썼어요.

- Hwang et al. 2021(문맥을 쓰는 한국어 높임 번역), 원은하 외 2021(소설 대사 말투), ‘당신’의 공손성 연구
- 김서형·홍종선 2015, 나동숙 2018(하오체·하게체), 송재목 2014, 권익수 2013, 임채훈 2008
- 의성어·의태어 번역 연구
- [문맥을 쓰는 일영 대화 번역, NLP2026](https://www.anlp.jp/proceedings/annual_meeting/2026/pdf_dir/C9-10.pdf): 앞 대화는 원문과 번역을 함께 줄 때 효과
- [鄭惠先 2005, 일본어와 한국어의 역할어](https://hdl.handle.net/2115/43908) (영어 초록만 확인)
- [ReDial](https://arxiv.org/abs/2410.11005), [AAVENUE](https://arxiv.org/abs/2408.14845), [Deas et al.](https://arxiv.org/abs/2305.14291): 흑인 영어는 틀린 영어가 아니라 고유한 문법을 가진 말
