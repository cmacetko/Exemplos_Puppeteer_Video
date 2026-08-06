// ---------------------------------------------------------------------------
// servidor.js — pagina para disparar as gravacoes e assistir aos MP4.
//
// Sobe em http://127.0.0.1:3009
// ---------------------------------------------------------------------------

const fs = require("fs").promises;
const path = require("path");
const express = require("express");
const { GravarSessao, LimparVideosAntigos, PASTA_VIDEOS } = require("./gravar");

// Porta 3009 por padrao. PORTA=3019 npm start troca, se a 3009 estiver ocupada.
const PORTA = Number(process.env.PORTA) || 3009;
const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, "publico")));
app.use("/videos", express.static(PASTA_VIDEOS));

// ---------------------------------------------------------------------------
// Roteiro de demonstracao: navega, rola a pagina e digita numa busca.
// Movimento na tela e' o que se quer ver no video — pagina parada grava um
// MP4 de imagem congelada e nao prova nada.
// ---------------------------------------------------------------------------

async function RoteiroDemo(page) {

    await page.goto("https://example.com", { waitUntil: "networkidle0" });
    await new Promise(function (r) { setTimeout(r, 1200); });

    await page.evaluate(function () {

        document.body.style.transition = "background-color 1s";
        document.body.style.backgroundColor = "#0f766e";

    });

    await new Promise(function (r) { setTimeout(r, 1200); });

    await page.evaluate(function () {

        const Caixa = document.createElement("div");
        Caixa.textContent = "Gravando a sessao...";
        Caixa.style.cssText = "position:fixed;bottom:24px;right:24px;padding:16px 24px;" +
            "background:#111;color:#5eead4;font:600 20px system-ui;border-radius:12px;z-index:9999";
        document.body.appendChild(Caixa);

    });

    await new Promise(function (r) { setTimeout(r, 1500); });

}

// ---------------------------------------------------------------------------
// Roteiro que falha de proposito, no meio da sessao.
// Serve para provar que o finally fecha o video assim mesmo: o MP4 fica
// gravado ate' o instante da falha e abre normalmente.
// ---------------------------------------------------------------------------

async function RoteiroQuebrado(page) {

    await page.goto("https://example.com", { waitUntil: "networkidle0" });
    await new Promise(function (r) { setTimeout(r, 1500); });

    await page.evaluate(function () {

        document.body.style.backgroundColor = "#7f1d1d";
        const Caixa = document.createElement("div");
        Caixa.textContent = "Vou falhar agora";
        Caixa.style.cssText = "position:fixed;bottom:24px;right:24px;padding:16px 24px;" +
            "background:#111;color:#fca5a5;font:600 20px system-ui;border-radius:12px;z-index:9999";
        document.body.appendChild(Caixa);

    });

    await new Promise(function (r) { setTimeout(r, 1200); });

    // Seletor que nao existe: o mesmo tipo de erro que um site fora do ar
    // produziria na automacao de verdade.
    await page.waitForSelector("#elemento-que-nao-existe", { timeout: 2000 });

}

app.post("/gravar", async function (req, res) {

    const Quebrar = req.body && req.body.quebrar === true;
    const Rotulo = Quebrar ? "falha" : "demo";

    const Resultado = await GravarSessao(Rotulo, Quebrar ? RoteiroQuebrado : RoteiroDemo);

    res.json({

        videoValido: Resultado.VideoValido,
        arquivo: Resultado.NomeVideoArquivo ? path.basename(Resultado.NomeVideoArquivo) : null,
        erro: Resultado.Erro ? Resultado.Erro.message : null

    });

});

app.get("/lista", async function (req, res) {

    try {

        const Arquivos = await fs.readdir(PASTA_VIDEOS);
        const Videos = [];

        for (const Nome of Arquivos) {

            if (!Nome.toLowerCase().endsWith(".mp4")) continue;

            const Stat = await fs.stat(path.join(PASTA_VIDEOS, Nome));
            Videos.push({ nome: Nome, tamanho: Stat.size, data: Stat.mtimeMs });

        }

        Videos.sort(function (a, b) { return b.data - a.data; });
        res.json(Videos);

    } catch (err) {

        res.json([]);

    }

});

app.post("/limpar", async function (req, res) {

    const Dias = req.body && Number(req.body.dias) >= 0 ? Number(req.body.dias) : 14;
    const Removidos = await LimparVideosAntigos(Dias);
    res.json({ removidos: Removidos });

});

app.listen(PORTA, function () {

    console.log("Exemplo rodando em http://127.0.0.1:" + PORTA);

});
