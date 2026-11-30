# Páginas Som e Cut (como o Fairlight e o Cut do DaVinci)

Mock: `som-cut-mock.png`. Barra de páginas: Média | Cut | Editar | Fusion | Cor | Som | Legendas | Entregar.

## Página Som (Fairlight)
- Timeline só de áudio: pistas Voz, Voz IA, Música, SFX com M (mute), S (solo), R (gravar), volume em dB.
- Linha de ganho por clip com keyframes (volume a mudar no tempo) e fades nas pontas dos clips.
- Mesa de mistura: por pista EQ de 4 bandas, compressor, pan, fader, medidor L/R, M/S.
- MASTER: medidor de loudness (LUFS integrado, true peak dBTP), alvo -14 LUFS.
- Rack de efeitos por pista: Isolar voz, Redução de ruído, De-esser, EQ, Compressor, Gate, Limiter, Reverb, Ducking, Normalizar.
- Gravar voz (microfone) direto para uma pista (ADR / voz-off).
- Atalhos do Fairlight.
- Técnica: as mesmas definições servem a pré-visualização (Web Audio: BiquadFilter, DynamicsCompressor, StereoPanner) e o export (ffmpeg: equalizer, acompressor, agate, alimiter, afftdn, deesser, aecho, volume com keyframes, loudnorm). Teste: medir o export e comparar com a pré-visualização.

## Página Cut (edição rápida de shorts)
- Fita de fonte: todos os ficheiros da Média como uma só fita, para correr e marcar.
- Duas timelines: visão geral (o vídeo todo) e detalhe à volta da cabeça de leitura.
- Botões grandes: Smart insert (no corte mais próximo), Append, Ripple overwrite, Close-up (zoom automático na cara), Place on top, Source overwrite (sincronizado por tempo).
- Detetor de planos longos (marca planos acima de X s), Revisão rápida (reproduz mais depressa nos planos longos), Exportar rápido (9:16, predefinição de redes).
- Visor 9:16 grande. Atalhos do Cut.
- Técnica: usa as edições que já existem em `src/lib/edit.js` (insert, overwrite, place on top, append) + novas (smart insert, ripple overwrite, close-up).

## Critérios
- Cada efeito de som: pré-visualização e export iguais (medido em dB/LUFS).
- Trocar de página não muda o projeto.
- Testes para cada efeito e cada edição nova.
