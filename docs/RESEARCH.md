# 번역 규칙의 근거

나랏말의 언어 규칙(`src/knowledge.js`)을 만들 때 본 자료예요. 관련 논문 전부는 아니에요.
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

## 검색 요약만 본 자료

본문을 확인하지 못해서 다른 자료와 겹치는 내용만 썼어요.

- Hwang et al. 2021(문맥을 쓰는 한국어 높임 번역), 원은하 외 2021(소설 대사 말투), ‘당신’의 공손성 연구
- 김서형·홍종선 2015, 나동숙 2018(하오체·하게체), 송재목 2014, 권익수 2013, 임채훈 2008
- 의성어·의태어 번역 연구
- [ReDial](https://arxiv.org/abs/2410.11005), [AAVENUE](https://arxiv.org/abs/2408.14845), [Deas et al.](https://arxiv.org/abs/2305.14291): 흑인 영어는 틀린 영어가 아니라 고유한 문법을 가진 말
