# WILD. e a animação do personagem

## Execução local

Use Node.js 22.15 ou posterior. Os comandos abaixo usam npm. Em PowerShell, também é possível chamar `npm.cmd`.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

A página de desenvolvimento abre em `http://localhost:5173/`. Acrescente `?calibrate` para inspecionar o enquadramento, as poses, os tempos e a região animada. O painel permite percorrer os frames, testar o retorno, comparar o fundo original e salvar frames de referência num JSON. O código do painel é removido pelo Vite na build de produção.

Com o servidor de desenvolvimento e a build disponíveis, execute `npm run test:browser`. O script encontra Chrome ou Edge nas instalações padrão do Windows. Use `WILD_BROWSER_PATH` para indicar outro executável, `WILD_TEST_URL` para trocar a URL, `WILD_PROD_URL` para medir uma instância de produção e `WILD_SCREENSHOTS` para escolher a pasta de capturas. Por padrão, as capturas vão para `.qa/chrome/`. `WILD_ENGINE` aceita `chromium`, `firefox` e `webkit` quando o executável compatível está disponível.

## Arquivos

| Local | Função |
| --- | --- |
| `assets/source/character/jaguar-head-original.mp4` | MP4 original, incluindo áudio. |
| `public/assets/character/` | Pôster, imagem editorial, manifesto e 26 recortes WebP da cabeça. |
| `scripts/media/character.py` e `character-calibration.json` | Inspeção e geração local com os parâmetros de recorte e poses. |
| `index.html` e `src/config/site.mjs` | Semântica e conteúdo inserido no HTML pelo Vite. |
| `src/styles/tokens.css` e `site.css` | Paleta, fontes, composição e pontos de quebra. |
| `src/animation/` | Calibração de movimento, mapeamento, carregamento e Canvas, ciclo de vida e painel. |
| `tests/` | Testes unitários e de navegador. |

O MP4 foi movido da raiz e manteve o SHA-256 `73e0fcb29912de403ef4dd8f5691208e1b62d10c4727880060a21ca9784dbca8`. O arquivo fica fora de `public/`, é bloqueado pelo servidor de desenvolvimento e fica fora de `dist/`.

## Análise do vídeo

FFprobe 9.1 identificou H.264 Main progressivo, 1280 × 720, 16:9, 24 fps constantes, 73 frames e duração de vídeo de 3,041667 s. O vídeo usa `yuv420p`, faixa limitada, matriz, primárias e transferência BT.709, a 3.547.008 bit/s. A faixa AAC-LC estéreo tem 44,1 kHz e 129.552 bit/s. O contêiner mede 1.417.001 bytes e 3,041995 s. O único keyframe detectado foi o frame 0, sem um segundo keyframe para medir intervalo.

Os frames foram inspecionados em duas folhas de contato. A primeira amostrou o clipe inteiro a cada quatro frames. A segunda mostrou poses ampliadas a cada dois frames até o frame 34. O trecho selecionado começa no frame 3 e termina no 29, ambos inclusivos. O segmento usa a primeira virada, antes da pausa à esquerda e do retorno. A direção foi calibrada em oito pontos, com interpolação entre eles.

| Direção | Frame de origem, a partir de zero | Tempo |
| --- | ---: | ---: |
| Esquerda | 29 | 1,208333 s |
| Frente | 13 | 0,541667 s |
| Direita | 3 | 0,125000 s |

Sem a composição, os extremos apresentaram diferenças médias de 8,50 e 9,11 níveis por canal RGB em relação à pose neutra na região amostrada do corpo. No fundo, as diferenças médias foram 0,22 e 0,15 em 255. A posição da câmera serviu como referência fixa. A composição utiliza o mesmo corpo, xícara e fundo em todas as poses. A máscara termina na transição do pescoço para a gola.

## Integração visual

A inspeção decodifica em RGB de faixa completa e amostra cinco retângulos de fundo a cada seis frames. Apura mediana, moda e extremos das medianas por frame. As laterais e a base esquerda mediram `#b8aa75`, o topo e a base direita mediram `#b6a875`. A lateral direita e a base esquerda também apresentaram `#b8aa77`. O gradiente da hero usa essas três cores. A área externa do pôster tem máscara suave em CSS, longe do rosto, da xícara e do terno. As cores dos frames de origem foram preservadas na conversão para WebP, sem correção seletiva de cor.

Instrument Serif normal e itálica dão escala editorial aos títulos. Arial atende à interface e à leitura longa. A paleta se completa com carvão `#211d15`, texto secundário `#3e3524`, creme `#f8f2e5`, papel `#fff9ed` e marrom `#6c4326`. Os tokens ficam em `src/styles/tokens.css`. Em telas largas, texto e personagem ocupam lados diferentes da cena. Abaixo de 800 px, o personagem fica logo depois do texto, com a proporção do recorte preservada.

## Renderização e desempenho

O pôster de 580 × 720 contém a pose neutra e é carregado com prioridade. A imagem editorial de 425 × 425 usa um recorte do frame 29 e carregamento preguiçoso. A faixa de áudio permanece apenas no MP4. A sequência tem 27 poses, sendo 26 recortes transparentes de 286 × 231 e a pose neutra do próprio pôster. O Canvas ocupa apenas o recorte de 312 × 252 nas coordenadas naturais do pôster. O limite de densidade é 1,5× e o buffer tem limite adicional pela resolução do recorte.

O manifesto só é solicitado após interação elegível. O carregador inicia até quatro decodificações em paralelo e prioriza as direções mais próximas do alvo. Enquanto carrega ou se algum recorte falhar, a pose mais próxima disponível é usada. Os recortes completamente decodificados correspondem a cerca de 6,55 MiB em RGBA, mais 1,59 MiB para o pôster e até 0,57 MiB para o buffer do Canvas, sem contar outras alocações do navegador. A estimativa vem das dimensões dos pixels. Quando hospedados, a estratégia prevê revalidação do manifesto e cache de longa duração para mídia com URLs versionadas.

A área interativa é a hero inteira. O pôster mantém um layout proporcional e o ponto focal do vídeo original fica em (642, 130), ou aproximadamente (0,5034, 0,1806) no pôster. As coordenadas de tela vêm do retângulo já transformado do pôster e são recalculadas em mudanças de tamanho e rolagem. A normalização é segmentada entre a borda esquerda, o ponto focal e a borda direita. A zona neutra vale 0,035, a sensibilidade vale 1 e o filtro exponencial usa 13 s⁻¹, com delta limitado a 50 ms e parada em 0,002. O Canvas é atualizado somente ao mudar de pose ou de resolução. O loop termina quando se estabiliza, é suspenso fora da viewport e na aba oculta e seus recursos são liberados ao sair da página.

Dispositivos com toque sem mouse, conexões 2G ou com economia de dados sinalizada e usuários com movimento reduzido recebem a pose neutra. O recurso de economia de dados depende do suporte do navegador. HTML e navegação continuam disponíveis com JavaScript desativado. Se o pôster falhar, o fundo da seção mantém o enquadramento e a leitura. O recorte inferior das pernas faz parte do arquivo original. Os movimentos são limitados às poses de origem de 24 fps.

## Verificação local

Os testes unitários e a build passaram. A suíte de navegador passou no Chrome 158 e Edge 158 com oito tamanhos de viewport, incluindo dois tamanhos móveis. Também houve uma execução por toque emulado. A comparação do trecho do corpo entre os dois extremos produziu capturas idênticas. A amostragem visual do fundo no Chrome em 1440 × 900 encontrou `#b8aa75` no fundo da página e `#b8a975` nas amostras junto à transição do pôster.

| Medida | Resultado |
| --- | ---: |
| Pôster neutro | 28.814 bytes |
| Imagem editorial | 13.776 bytes |
| Manifesto | 3.934 bytes |
| 26 recortes WebP | 257.242 bytes |
| Total dos derivados do personagem | 303.766 bytes |
| LCP local, Chrome headless, 1440 × 900 | 88 ms |
| CLS da mesma execução | 0,00093 |
| Evento de ponteiro até o primeiro rAF após a mudança de Canvas, nove amostras | 6–14 ms |

A medição do ponteiro foi feita com os recortes já carregados. Estes são dados de laboratório em loopback. INP de campo, Firefox, Safari e dispositivos físicos ficam fora desse recorte de verificação.

## Regenerar após substituir o vídeo

Coloque Python 3, FFmpeg e FFprobe com `libwebp` no PATH. Os seguintes comandos foram executados para validar metadados, preparar as folhas e gerar os arquivos:

```sh
ffprobe -v error -show_format -show_streams -of json assets/source/character/jaguar-head-original.mp4
ffprobe -v error -select_streams v -skip_frame nokey -show_entries frame=best_effort_timestamp_time,pict_type -of csv=p=0 assets/source/character/jaguar-head-original.mp4
ffmpeg -v error -i assets/source/character/jaguar-head-original.mp4 -vf "select='not(mod(n,4))',scale=256:144,tile=4x5" -frames:v 1 .contact.png
ffmpeg -v error -i assets/source/character/jaguar-head-original.mp4 -vf "select='lte(n,34)*not(mod(n,2))',crop=300:278:485:12,scale=150:139,tile=6x3" -frames:v 1 .poses.png
python scripts/media/character.py --inspect
npm run media
```

As folhas foram geradas antes de mover o arquivo. Os comandos acima usam o caminho atual da mesma fonte. `--source` permite inspecionar um arquivo candidato. Antes de gerar os derivados de outro clipe, confira resolução, taxa de quadros e matriz de cor. Atualize as dimensões, o recorte do pôster, o recorte animado, o ponto focal e as poses em `character-calibration.json`. Revise o recorte editorial, a máscara e os retângulos de amostragem em `character.py` se o enquadramento mudar. Transfira as poses anotadas pelo painel para o arquivo de calibração e confira as poses intermediárias em uma nova folha de contato.

Ajuste o posicionamento na página com `--character-center` e `--character-height` em `site.css`. Se mudar a proporção do pôster, atualize também `aspect-ratio` no CSS e as dimensões no HTML. Aplique a paleta medida aos tokens e atualize `theme-color` e o ícone da marca. Regere os derivados e execute a build e os testes.
