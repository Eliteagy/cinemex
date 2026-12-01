# Repos do Gui (01/12/2026): o que entra no Cinemex

Repos analisados (clonados só para ler, nada foi executado).

| Repo | O que é | Licença | Decisão |
|---|---|---|---|
| PeakCut (haziqahmedqasmi) | Link YouTube/Twitch → IA escolhe momentos → clips 9:16 com legendas e hook | MIT | **Aba YouTube** (shorts virais), com as ideias e prompts do PeakCut |
| sfx-kit (wyzowl) | 320 SFX originais com metadados: uso, evitar, ponto de sincronia, nível | CC0 (sem crédito) | **Entra na biblioteca de SFX** com sincronia automática |
| earshot (Leonxlnx) | "Ouvidos" para IA: medir LUFS/picos, descrever sons, escolher SFX, criticar mistura | MIT | **Já instalado no PC**: ligo-o à página Som e ao auto-SFX |
| tiny-voca-it | TTS só em **italiano** | Apache 2.0 | Não serve; em vez disso **voz PT-PT local** (Piper, voz "tugão") |
| raea (shinyobjectz) | Motor que renderiza React/TS (vídeo, motion, 3D) na GPU | FSL 1.1 (uso interno OK, não vender concorrente) | **2.º motor de render rápido** para o Motion |
| rene (eyecan-ai) | Dataset "Relight My NeRF" (reiluminação) | — | Não acelera a app: fica de fora |
| open-design (nexu-io) | Workspace de design com agentes, design systems, OpenMotion | Apache 2.0 | **Kits de marca por cliente** + referências de motion para a página Motion |
| open-higgsfield (wide-trace) | Estúdio para 38 modelos de imagem/vídeo (precisa chave Higgsfield) | **sem licença** (não se pode copiar código) | **Depois** (escolha do Gui) |
| ArtCraft (storytold) | IDE de imagem/vídeo IA: composição 2D/3D, remover fundo, posar personagens, imagem→3D, reiluminação | Apache 2.0 / MIT | Ideias abaixo (o Gui escolhe) |

## Fase 1: Aba YouTube (pedido principal)
- Nova aba **YouTube** na página Cut (e botão na Média): campo "Cola o link do YouTube".
- Passos visíveis: Baixar (yt-dlp) → Transcrever (Whisper local) → IA escolhe 3-10 momentos → Montar.
- Lista de momentos com nota (viral 1-10), hook, início/fim, ouvir/ver; desmarcar os que não queres; mudar quantidade e duração (15-60 s).
- "Criar shorts": cada momento vira **uma timeline 9:16 própria** (Seguir cara, legendas no estilo escolhido, hook no início), lado a lado num separador "Shorts"; abre-se no Editar para afinar.
- Do PeakCut (MIT, com crédito no código): prompt de escolha de momentos (estranho que nunca viu o canal), regras de hook e fim limpo, cortar no fim de frase.
- MCP `youtube_shorts {url, count}` para o Claude fazer o mesmo.

## Fase 2: Som
- **sfx-kit**: 320 sons em Música\Cinemex\SFX\sfx-kit, catálogo com `use_for`, `avoid_for`, ponto de sincronia: o auto-SFX coloca o som com o pico em cima do corte/palavra.
- **earshot** na página Som: botão "Analisar mistura" (LUFS, true peak, voz vs música, avisos) e "Ouvir SFX" (descreve e confirma se o som encaixa).

## Fase 3: Voz PT-PT local
- Piper (voz pt_PT "tugão", grátis, offline) no Gerador de voz, ao lado de Edge (Duarte) e ElevenLabs.

## Fase 4: raea
- Rever o instalador antes de correr (o padrão `curl | sh` mete skills em ~/.claude; vão para o pacote, regra do Gui).
- Página Motion: escolha "Motor: Remotion | raea"; comparar velocidade no mesmo motion.

## Fase 5: Marca do cliente (open-design)
- "Kit de marca" por cliente: cores, fontes, logo. Motions, legendas e cartões usam o kit do projeto.
- Referências de motion do OpenMotion como modelos extra na Biblioteca.

## ArtCraft: o que dá para tirar (escolhe)
1. Remover fundo de imagens (logo, foto do consultor) para usar como camada.
2. Editar imagem por texto (ex.: "tira o carro da frente da casa").
3. Imagem → vídeo (animar foto do imóvel para B-roll).
4. Reiluminar (mudar a luz de uma foto/plano).
5. Composição 2D por camadas (montar thumbnail/capa no Cinemex).

## Ainda pendente
- Biblioteca de música (docs/design/musica-PLAN.md): à espera de "sim" e da chave Jamendo.

## Critérios
- YouTube: link → shorts 9:16 com legendas na timeline sem mais cliques; testado com um vídeo real.
- Cada fase com testes e verificação na app antes de dizer que está feito.
