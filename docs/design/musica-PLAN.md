# Biblioteca de música (pedido 01/12/2026)

Pedido do Gui: "uma parte de música, como se fosse uma lista gigantesca de músicas que eu posso baixar e meter literalmente no vídeo".

## Onde
Separador **Música** na página Som (painel da esquerda) e no Editar (separador "Música" no painel da direita). Mesma lista nos dois.

## Fonte das músicas (legais para usar em vídeos)
1. **Openverse** (sem chave, já testado): Jamendo, ccMixter, Freesound e outros. Centenas de milhares de faixas Creative Commons. Filtro por defeito: **só licenças que permitem uso comercial** (trabalho de clientes).
2. **Jamendo direto** (opcional, ~600 000 faixas): precisa de um `client_id` grátis (devportal.jamendo.com). Com ele, a lista fica maior e com filtros de BPM, voz/instrumental e popularidade.
3. **A tua pasta** Música\Cinemex (o que já existe) e as faixas já baixadas.

## Ecrã
- Pesquisa + chips: Ambiente (Calma, Motivação, Épico, Lofi, Corporate, Piano, Cinemático, Trap/Phonk, Pop, Imobiliário/Luxo), Só instrumental, Duração (< 1 min, 1-3, > 3).
- Lista infinita (rola e carrega mais): capa, título, artista, género, duração, licença (CC BY / CC0…), botão ▶ ouvir (prévia com forma de onda), ⬇ Baixar, ＋ Pôr no vídeo.
- "Pôr no vídeo": baixa (se ainda não estiver), mete na pista Música na cabeça de leitura, ajusta ao fim do vídeo com fade out e ducking por baixo da voz (o que o Cinemex já faz).
- Separador "Baixadas": as que já tens no PC (offline).
- Créditos: cada faixa guarda a atribuição; botão "Copiar créditos" do projeto (para a descrição do post, quando a licença pede).

## Técnica
- `electron/musiclib.cjs`: pesquisa Openverse/Jamendo no processo principal (sem CORS), cache das pesquisas, download para `Música\Cinemex\Baixadas\<artista> - <título>.mp3` com o ficheiro `.json` da licença ao lado; só URLs https dos fornecedores conhecidos.
- Prévia: stream direto da URL do fornecedor (sem baixar).
- MCP: `search_music`, `add_music` (o Claude escolhe e mete a música por pedido).

## Riscos
- Openverse sem chave tem limite de pedidos por hora e devolve no máximo ~240 resultados por pesquisa: chega para navegar, mas a "lista gigante" a sério é com a chave grátis do Jamendo.
- Música CC BY obriga a dar crédito ao autor. CC BY-NC não pode ser usada em trabalho pago: fica escondida por defeito.
- Música comercial (Spotify, êxitos) não é legal sem licença: não entra.

## Critérios
- Pesquisar "cinematic" → lista com ouvir, baixar e pôr no vídeo em 2 cliques.
- A faixa fica na pista Música, com fade e ducking, e no export.
- Créditos copiáveis.
