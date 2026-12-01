# Página Motion (motion design com Remotion)

Pedido do Gui (01/12/2026): "uma cena para gerar motion design e para fazer motion design" dentro do Cinemex.
Escolhas dele: motor **Remotion (React)**; modos **Gerar com IA + Biblioteca de modelos + Sobre o vídeo**; uso **ambos** (grafismos por cima de reels E vídeos só de motion).

Mock: `motion-mock.png` (a gerar). Barra de páginas: Média | Cut | Editar | **Motion** | Fusion | Cor | Som | Legendas | Entregar (Shift+9).

## Layout (mesmo estilo da app toda: `app-toda-mock.png`)
- **Esquerda: Biblioteca / Gerar com IA** (2 separadores)
  - Biblioteca: grelha de modelos com miniatura a mexer ao passar o rato; filtros (Títulos, Lower thirds, Números, Imobiliário, Ícones, Setas, Transições, CTA, Fundos).
  - Gerar com IA: caixa de texto ("contador 350 mil € a subir com brilho dourado"), formato (Overlay transparente / Cena completa), duração; Claude, Gemini e GPT geram um cada, lado a lado; "Usar" e "Guardar na biblioteca".
- **Centro: Visor**
  - Interruptor **Sobre o vídeo / Cena**. Sobre o vídeo: o frame do projeto por baixo e o motion transparente por cima; arrastar para mover, cantos para escalar. Zonas seguras 9:16 (Reels/TikTok).
  - Transporte e timecode iguais ao resto da app.
- **Direita: Propriedades / Código**
  - Propriedades geradas do esquema do modelo: textos, cores (paleta do cliente), números, fonte, duração, entrada/saída, ease.
  - Código: TSX do motion (para afinar à mão ou pedir "muda X" à IA).
- **Baixo: timeline de motions**: camadas do motion (quando o modelo expõe sequências) + posição do clip motion na timeline do projeto.

## Modelos iniciais (12)
Título cinema, Lower third (nome + cargo), Contador de preço, Cartão de imóvel (preço · T3 · m²), Lista de pontos (1-2-3-4), Ícones animados (casa, chave, €, check), Seta / círculo a apontar, Barra de progresso, Logo reveal, CTA "comenta VENDER", Transição (whip, light leak), Mapa com pin.
Todos com texto/cores editáveis, 9:16 e 16:9.

## Técnica
- Pré-visualização: `@remotion/player` na página e no visor do Editar (sincronizado com a cabeça de leitura).
- Export: `@remotion/bundler` + `@remotion/renderer` no processo principal (Electron). Overlays em ProRes 4444 / VP9 com transparência, em cache por hash (código + props); o render.cjs põe-nos por cima como qualquer clip. Cena completa = MP4 H.264 direto.
- Clip novo `kind: 'motion'` (compId, props, código) numa pista "Motion"; aparece na timeline do Editar e é exportado com o resto.
- IA: mesmo caminho do Gerador de efeitos (llm.cjs Claude, OmniRoute Gemini, Codex GPT). Cada IA devolve um componente TSX + esquema zod das props.
- Segurança do código gerado: só imports permitidos (react, remotion, @remotion/shapes, paths, noise, transitions, google-fonts); sem fetch/require/eval/window.*; corre num iframe sandbox (sem Node). Código rejeitado mostra o motivo e pede à IA para corrigir.
- Browser do render: Brave (`browserExecutable`); se o Remotion falhar com o Brave, usa o chrome-headless-shell do Remotion (aviso).
- MCP: `list_motions`, `add_motion`, `generate_motion`, `update_motion`, `render_motion` (o Claude também faz motions por fala).

## Fases
1. Motor: Remotion no Electron (player + render com alpha + cache) e clip `motion` na timeline/export. Teste: overlay exportado = pré-visualização (frame a frame).
2. Página Motion com layout do mock + 12 modelos + painel de propriedades.
3. Gerar com IA (3 IAs, sandbox, guardar na biblioteca) + MCP.
4. Sobre o vídeo: arrastar/escalar no visor, zonas seguras, cores do cliente.

## Riscos
- Remotion precisa de Chromium headless: tamanho e tempo de render (~1-3 s por segundo de vídeo). Cache evita re-render.
- Licença Remotion: grátis para pessoas e empresas até 3 colaboradores; acima disso, licença paga. A Elite cabe no grátis hoje.
- Código de IA pode partir: validação + 1 retry automático com o erro.

## Critérios de aceitação
- Build lado a lado com o mock, mesmo layout (lição 36).
- Modelo da biblioteca → props editadas → arrastado para o reel → export igual à pré-visualização.
- Prompt → 3 motions em < 90 s → um usado no reel.
- Vídeo só de motion 9:16 exportado em MP4.
- Testes do motor + 0 erros na consola.
