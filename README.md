# Exemplos_Puppeteer_Video

Grava uma sessão do [Puppeteer](https://pptr.dev/) em **MP4**, com uma página
para disparar as gravações, assistir aos vídeos e testar a limpeza por
retenção.

Código de apoio do artigo
[Node.js: gravando em MP4 uma sessão do Puppeteer](https://blog.palomamacetko.com.br/nodejs-gravando-em-mp4-uma-sessao-do-puppeteer/).

## Como rodar

Precisa de **Node.js 18+** e do **FFmpeg** no `PATH`.

```bash
npm install --legacy-peer-deps
npx puppeteer browsers install chrome
npm start
```

Abra <http://127.0.0.1:3009>. Se a porta estiver ocupada:

```bash
PORTA=3040 npm start
```

## Os arquivos

| Arquivo | Papel |
|---|---|
| `gravar.js` | `GravarSessao()` e `LimparVideosAntigos()` — é aqui que mora tudo |
| `servidor.js` | Express: dispara as gravações e serve os vídeos |
| `publico/index.html` | Página com os botões e o player |
| `videos/` | Os `.mp4` gerados (criada sozinha) |

## As armadilhas

**1. `npm install` falha com conflito de peer dependency.** O
`puppeteer-screen-recorder@3.0.6` fixa `peer puppeteer@"19.0.0"` — versão
exata, não faixa. Com o Puppeteer 24 o npm recusa a instalação. O
`--legacy-peer-deps` resolve, e a combinação roda: o recorder usa o
`Page.startScreencast` do CDP, que não mudou.

**2. Iniciar a gravação não pode derrubar a automação.** Se o FFmpeg não
estiver instalado, o `start()` estoura. Ele fica num `try/catch` que só
avisa — perder o vídeo é melhor que perder a execução.

**3. O `stop()` tem de estar no `finally`.** É ele que escreve o índice
final do MP4. Mate o processo no meio de uma gravação e o arquivo **nem
chega a existir**:

```bash
node -e "…" &   # inicia a gravação
kill -9 $!      # mata no meio
ls morto.mp4    # No such file or directory
```

**4. Vídeo fantasma.** Por causa de (3), nunca guarde o caminho do `.mp4`
sem conferir o disco. O código só considera o vídeo bom quando o `stop()`
não lançou **e** `stat().size > 0`.

**5. Retenção com `0` dias.** O guarda `Number(dias) > 0 ? dias : 14`
transforma `0` em `14` e a limpeza "apague tudo agora" não remove nada,
em silêncio. Tem de ser `>= 0` — o comentário está no código.

## Prove você mesmo

O botão **"Gravar sessão que falha no meio"** roda um roteiro que estoura
num seletor inexistente. Repare que o MP4 aparece na lista assim mesmo e
abre no player: foi o `finally` que o fechou.

Para ver a armadilha 5 acontecer, troque em `gravar.js`:

```js
const Dias = Number(DiasRetencao) >= 0 ? Number(DiasRetencao) : 14;
//                                ^^ troque por >  e o botao "0 dias" para de funcionar
```
