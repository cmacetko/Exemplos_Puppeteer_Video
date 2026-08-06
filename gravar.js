// ---------------------------------------------------------------------------
// gravar.js — grava uma sessao do Puppeteer em MP4.
//
// A ideia inteira do arquivo: o video e' um subproduto: se a gravacao falhar,
// a automacao tem de continuar. E se a automacao falhar, o video tem de ser
// fechado assim mesmo — senao sobra um .mp4 sem o cabecalho final, que o
// player nao abre.
// ---------------------------------------------------------------------------

const fs = require("fs").promises;
const path = require("path");
const puppeteer = require("puppeteer");
const { PuppeteerScreenRecorder } = require("puppeteer-screen-recorder");

const PASTA_VIDEOS = path.join(__dirname, "videos");

// ---------------------------------------------------------------------------
// Nome do arquivo: rotulo + carimbo de tempo. O carimbo evita que duas
// execucoes seguidas escrevam no mesmo .mp4 (o FFmpeg nao avisa, so sobrescreve).
// ---------------------------------------------------------------------------

function MontarNomeVideo(Rotulo) {

    const Limpo = String(Rotulo || "sessao").replace(/[^\w-]/g, "_");

    return path.join(PASTA_VIDEOS, Limpo + "_" + Date.now() + ".mp4");

}

// ---------------------------------------------------------------------------
// Configuracao do recorder. O que importa aqui:
//
// - fps 25 e' suficiente para auditoria e mantem o arquivo pequeno;
// - followNewTab garante que, se a automacao abrir uma aba nova, o video
//   acompanha em vez de continuar filmando a aba antiga (parada);
// - videoCrf: quanto MAIOR, menor o arquivo e pior a imagem. 18 mantem o
//   texto da tela legivel, que e' o unico motivo de gravar.
// ---------------------------------------------------------------------------

const CONFIG_RECORDER = {

    followNewTab: true,
    fps: 25,
    videoFrame: { width: 1280, height: 720 },
    aspectRatio: "16:9",
    videoCrf: 18,
    videoCodec: "libx264",
    videoPreset: "ultrafast",
    autopad: { color: "black" }

};

// ---------------------------------------------------------------------------
// GravarSessao(Rotulo, Roteiro)
//
// Roteiro e' uma funcao async que recebe a `page` e faz a automacao.
// Devolve { VideoValido, NomeVideoArquivo, Erro }.
//
// O contrato: o video so e' dado como bom quando stop() NAO lancou E o arquivo
// existe com tamanho > 0. Qualquer outra combinacao vale como "sem video".
// ---------------------------------------------------------------------------

async function GravarSessao(Rotulo, Roteiro) {

    await fs.mkdir(PASTA_VIDEOS, { recursive: true });

    const Navegador = await puppeteer.launch({

        headless: "new",
        args: ["--no-sandbox", "--window-size=1280,720"]

    });

    const page = await Navegador.newPage();
    await page.setViewport({ width: 1280, height: 720 });

    // -----------------------------------------------------------------------
    // Inicio da gravacao — em try/catch que NAO interrompe o fluxo.
    // Se o FFmpeg nao estiver instalado, e' aqui que estoura. A automacao
    // continua sem video; perder o registro e' melhor que perder a execucao.
    // -----------------------------------------------------------------------

    var Recorder = null;
    var NomeVideoArquivo = null;

    try {

        NomeVideoArquivo = MontarNomeVideo(Rotulo);
        Recorder = new PuppeteerScreenRecorder(page, CONFIG_RECORDER);
        await Recorder.start(NomeVideoArquivo);
        console.log("Gravacao iniciada:", path.basename(NomeVideoArquivo));

    } catch (errRec) {

        console.log("Aviso: gravacao nao iniciada:", errRec.message);
        Recorder = null;
        NomeVideoArquivo = null;

    }

    var Erro = null;

    try {

        await Roteiro(page);

    } catch (errRoteiro) {

        // Guarda o erro e segue: o finally ainda precisa fechar o video.
        Erro = errRoteiro;
        console.log("Roteiro falhou:", errRoteiro.message);

    } finally {

        var GravacaoFinalizadaOk = false;

        if (Recorder) {

            try {

                // Este stop() e' o que escreve o indice final do MP4. Sem ele o
                // arquivo existe, tem tamanho, e mesmo assim nao abre em player
                // nenhum.
                await Recorder.stop();
                GravacaoFinalizadaOk = true;
                console.log("Gravacao finalizada:", path.basename(NomeVideoArquivo));

            } catch (errStop) {

                // Quando a sessao morre por timeout do protocolo, o screencast
                // trava junto e o stop() estoura aqui. Registrar o motivo real
                // separa "o video falhou" de "a automacao falhou" — sao coisas
                // diferentes e so este log distingue as duas.
                console.log("Aviso: erro ao finalizar gravacao:", errStop.message);

            }

        }

        await Navegador.close().catch(function () { });

    }

    // -----------------------------------------------------------------------
    // Video fantasma: so confie no caminho depois de conferir o disco.
    // Em timeout o .mp4 as vezes nem chega a ser criado, e guardar o caminho
    // geraria um registro apontando para um arquivo que nao existe.
    // -----------------------------------------------------------------------

    var VideoValido = false;

    if (NomeVideoArquivo && GravacaoFinalizadaOk) {

        try {

            const Estatistica = await fs.stat(NomeVideoArquivo);
            VideoValido = Estatistica.isFile() && Estatistica.size > 0;

        } catch (errStat) {

            console.log("Aviso: video inacessivel:", errStat.message);
            VideoValido = false;

        }

    }

    return {

        VideoValido: VideoValido,
        NomeVideoArquivo: VideoValido ? NomeVideoArquivo : null,
        Erro: Erro

    };

}

// ---------------------------------------------------------------------------
// LimparVideosAntigos(DiasRetencao)
//
// Best-effort: erro aqui nunca derruba o servidor. So toca em .mp4 — a pasta
// pode ter subpastas e nao e' papel da limpeza descobrir o que sao.
// ---------------------------------------------------------------------------

async function LimparVideosAntigos(DiasRetencao) {

    // Repare no `>= 0`: com `> 0`, um DiasRetencao igual a 0 cairia no padrao 14
    // e a limpeza "apague tudo agora" nao removeria nada — silenciosamente.
    const Dias = Number(DiasRetencao) >= 0 ? Number(DiasRetencao) : 14;
    const LimiteMs = Dias * 24 * 60 * 60 * 1000;
    const Agora = Date.now();

    var Removidos = 0;

    try {

        const Arquivos = await fs.readdir(PASTA_VIDEOS);

        for (const Nome of Arquivos) {

            if (!Nome.toLowerCase().endsWith(".mp4")) continue;

            const Caminho = path.join(PASTA_VIDEOS, Nome);

            try {

                const Stat = await fs.stat(Caminho);

                if (!Stat.isFile()) continue;

                if (Agora - Stat.mtimeMs > LimiteMs) {

                    await fs.unlink(Caminho);
                    Removidos++;
                    console.log("Video removido (antigo):", Nome);

                }

            } catch (errArquivo) {

                console.log("Aviso: nao foi possivel avaliar", Nome + ":", errArquivo.message);

            }

        }

    } catch (errPasta) {

        console.log("Aviso: limpeza ignorada:", errPasta.message);

    }

    return Removidos;

}

module.exports = { GravarSessao, LimparVideosAntigos, PASTA_VIDEOS };
