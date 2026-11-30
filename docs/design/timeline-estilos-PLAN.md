# Estilos de timeline: After Effects, DaVinci, Premiere, CapCut

## Objetivo
Um seletor na barra da timeline muda o estilo da timeline inteira: aspeto, comportamento e atalhos.
O projeto (.ecproj) é o mesmo nos 4 estilos. Só muda a forma de ver e de editar.
O estilo escolhido fica guardado neste PC (como os atalhos).

## O que fica fixo
- Os dados: tracks, clips, keyframes, marcadores, export. Nada de novo no formato do projeto.
- O resto da app (Média, Cor, Fusion, Legendas, Entregar) não muda.
- O editor de atalhos (Atalhos) continua a funcionar: cada estilo traz o seu mapa por defeito e o Gui pode mudar teclas por cima.

## Os 4 estilos

### 1. DaVinci (o que existe hoje, afinado)
- Vídeo em cima (V2, V1), áudio em baixo (A1, A2), cabeçalhos com lock/mute/olho.
- Ferramentas: A (seleção), T (trim), B (blade). Ripple, roll, slip, slide (já existe em `src/lib/edit.js`).
- Atalhos Resolve: JKL, I/O, F9-F12, Ctrl+B, Ctrl+Shift+[ e ] (ripple start/end), Alt+X, G (flag), M (marcador).

### 2. Premiere
- Mesma disposição em faixas, com colunas de source patching e track targeting à esquerda (V1/A1 azuis).
- Atalhos Premiere: V (seleção), C (razor), B (ripple edit), N (rolling), Y (slip), U (slide), Q / W (ripple trim previous/next edit to playhead), Ctrl+K (add edit), Shift+Delete (ripple delete), , e . (insert / overwrite), JKL, I/O, M.
- Snapping S liga/desliga; Ctrl+D transição por defeito.

### 3. After Effects
- Cada clip é uma LAYER numa linha própria, numeradas (1 em cima = à frente). Sem faixas partilhadas.
- Cada layer abre com o triângulo e mostra Transform (Anchor, Position, Scale, Rotation, Opacity) com keyframes em diamante na linha do tempo da própria propriedade.
- Graph editor (Shift+F3) com as curvas de velocidade e os easings que já existem (`src/lib/anim.js`).
- Work area (B / N) em vez de In/Out; barra de duração da layer.
- Atalhos AE: P / S / R / T / A (mostrar uma propriedade), U (só propriedades com keyframes), Alt+P/S/R/T (keyframe), F9 (easy ease), Shift+F9 / Ctrl+Shift+F9 (ease in/out), Alt+[ e Alt+] (aparar in/out da layer à cabeça de leitura), Ctrl+Shift+D (dividir layer), [ e ] (mover in/out para a cabeça de leitura), J / K (keyframe anterior/seguinte), Ctrl+D (duplicar), Ctrl+Alt+seta (mover layer).
- Na exportação o resultado é o mesmo: as layers são as tracks de hoje (uma track por layer quando o estilo AE está ligado; ao voltar a DaVinci as tracks ficam como estão).

### 4. CapCut
- Magnetic main track: a faixa principal fecha buracos sozinha ao apagar, mover ou aparar.
- Camadas extra (texto, legendas, sticker, efeitos, áudio) em pistas finas por cima e por baixo, ligadas ao clip principal (mexer no clip principal arrasta as que estão presas a ele).
- Clips grandes com thumbnails; zoom com Ctrl+roda.
- Atalhos CapCut: Ctrl+B (dividir), Q / W (apagar à esquerda / à direita da cabeça de leitura), Delete (apagar com ripple), Ctrl+D (duplicar), N (magnetismo on/off), Shift+Z (encaixar tudo no ecrã), Alt+arrastar (copiar).

## Técnica (resumo)
- `src/lib/tlstyles.js`: definição de cada estilo (layout, regras de comportamento, mapa de atalhos).
- `keys.ts`: as ações passam a ter `keys` por estilo; as teclas que o Gui mudou continuam a mandar.
- Comportamento magnetic e "layer = linha" como regras puras em `src/lib/edit.js`, com testes.
- `Timeline.tsx` dividido: base comum + vista por estilo (DaVinci/Premiere partilham a vista em faixas; AE e CapCut têm vista própria).
- MCP: `set_timeline_style` (Claude também muda o estilo).

## Fases
1. Mocks dos 4 estilos (este passo) → "sim" do Gui.
2. Base: seletor, estilo guardado, mapas de atalhos por estilo, Premiere e DaVinci.
3. CapCut (magnetic + pistas ligadas).
4. After Effects (layers, propriedades com keyframes, graph editor, work area).
5. Testes por estilo + verificação lado a lado com o mock + commit e push.

## Riscos
- Atalhos que chocam com os atuais (ex.: T hoje é ferramenta de trim; no Premiere T não existe; no AE T é opacidade). Resolve-se com mapa por estilo.
- AE: muitas layers num projeto longo (vlog com 200 clips) → lista virtualizada.
- Magnetic do CapCut num projeto feito noutro estilo com buracos na V1: ao ligar o CapCut pergunta se fecha os buracos.

## Critérios de aceitação
- Trocar de estilo não muda o vídeo exportado (teste: export igual antes e depois de trocar).
- Cada atalho listado acima faz o que faz no programa original (teste por estilo).
- Cada estilo, ao lado do mock aprovado, lê-se como esse programa.
