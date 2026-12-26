/*
  Formulário do Estallo CRM no site do cliente.

    <div data-estallo-form="TOKEN"></div>
    <script src="https://SEU-CRM/embed/formulario.js" async></script>

  O formulário abre num iframe: o CSS do site não o quebra e o dele não mexe no site. Com "Rastrear
  links WhatsApp" ligado, nada aparece fixo: o clique num link do WhatsApp abre o formulário em
  popup e, depois do envio, a conversa abre em outra aba.
*/
(function () {
  "use strict";
  var script = document.currentScript;
  if (!script || !script.src) return;
  var base = new URL(script.src).origin;
  var RASTREIO = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "fbclid"];
  var CHAVE = "estallo_rastreio";
  var TRINTA_DIAS = 30 * 24 * 60 * 60 * 1000;

  /* A campanha que trouxe a pessoa vale por 30 dias: quem volta depois, sem utm, ainda conta para ela. */
  function rastreio() {
    var query = new URLSearchParams(location.search);
    var atual = {};
    RASTREIO.forEach(function (nome) {
      if (query.get(nome)) atual[nome] = query.get(nome).slice(0, 300);
    });
    try {
      if (Object.keys(atual).length) {
        localStorage.setItem(CHAVE, JSON.stringify({ valores: atual, ate: Date.now() + TRINTA_DIAS }));
      } else {
        var guardado = JSON.parse(localStorage.getItem(CHAVE) || "null");
        if (guardado && guardado.ate > Date.now()) return guardado.valores || {};
      }
    } catch (e) {
      /* Navegação privada: segue só com o que está no endereço. */
    }
    return atual;
  }

  function criarIframe(token, modo) {
    var query = new URLSearchParams(rastreio());
    query.set("embed", modo);
    query.set("pagina", location.origin + location.pathname);
    var iframe = document.createElement("iframe");
    iframe.src = base + "/f/" + encodeURIComponent(token) + "?" + query.toString();
    iframe.title = "Formulário";
    iframe.style.cssText = "display:block;width:100%;height:0;border:0;color-scheme:normal;background:transparent";
    return iframe;
  }

  /* `aoReceber(tipo, dados)` só com mensagem DESTE iframe e da origem do CRM. */
  function ouvir(iframe, token, aoReceber) {
    function escutar(evento) {
      if (evento.origin !== base || evento.source !== iframe.contentWindow) return;
      var dados = evento.data || {};
      if (dados.origem !== "estallo-formulario") return;
      if (dados.tipo === "altura" && dados.altura > 0) iframe.style.height = Math.min(dados.altura, 10000) + "px";
      if (dados.tipo === "pronto") {
        var query = new URLSearchParams(location.search);
        var valores = {};
        (dados.ocultos || []).forEach(function (chave) {
          if (query.get(chave)) valores[chave] = query.get(chave).slice(0, 500);
        });
        iframe.contentWindow.postMessage({ origem: "estallo-site", valores: valores }, base);
      }
      if (dados.tipo === "enviado") {
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({ event: "estallo_formulario_enviado", formulario: token });
      }
      aoReceber(dados.tipo, dados);
    }
    window.addEventListener("message", escutar);
    return function () {
      window.removeEventListener("message", escutar);
    };
  }

  function ehWhatsapp(href) {
    try {
      var url = new URL(href, location.href);
      return url.protocol === "whatsapp:" || /^(wa\.me|(api|web|chat)\.whatsapp\.com|(www\.)?whatsapp\.com)$/i.test(url.hostname);
    } catch (e) {
      return false;
    }
  }

  var tokenDoWhatsapp = null;

  function abrirPopup(destino) {
    var antes = document.activeElement;
    var fundo = document.createElement("div");
    fundo.setAttribute("role", "dialog");
    fundo.setAttribute("aria-modal", "true");
    fundo.setAttribute("aria-label", "Formulário");
    fundo.style.cssText =
      "position:fixed;inset:0;z-index:2147483647;overflow:auto;padding:56px 16px 24px;background:rgba(0,0,0,.6);box-sizing:border-box";
    var caixa = document.createElement("div");
    caixa.style.cssText = "position:relative;max-width:820px;margin:0 auto";
    var fechar = document.createElement("button");
    fechar.type = "button";
    fechar.setAttribute("aria-label", "Fechar");
    fechar.textContent = "\u00d7";
    fechar.style.cssText =
      "position:fixed;top:8px;right:12px;width:44px;height:44px;border:0;border-radius:50%;background:#fff;color:#111;font:28px/1 sans-serif;cursor:pointer";
    var iframe = criarIframe(tokenDoWhatsapp, "whatsapp");
    caixa.appendChild(iframe);
    fundo.appendChild(fechar);
    fundo.appendChild(caixa);

    var parar = ouvir(iframe, tokenDoWhatsapp, function (tipo) {
      if (tipo !== "enviado") return;
      var aba = window.open(destino, "_blank");
      if (aba) {
        aba.opener = null;
        sair();
        return;
      }
      /* Aba nova bloqueada pelo navegador: o clique da pessoa abre. */
      var link = document.createElement("a");
      link.href = destino;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Continuar para o WhatsApp";
      link.style.cssText =
        "display:block;margin:16px auto 0;max-width:320px;padding:14px 20px;border-radius:8px;background:#0b7a43;color:#fff;font:700 16px/1.3 sans-serif;text-align:center;text-decoration:none";
      link.addEventListener("click", sair);
      caixa.appendChild(link);
      link.focus();
    });

    function sair() {
      parar();
      document.removeEventListener("keydown", tecla);
      fundo.remove();
      if (antes && antes.focus) antes.focus();
    }
    function tecla(evento) {
      if (evento.key === "Escape") sair();
    }
    fechar.addEventListener("click", sair);
    fundo.addEventListener("click", function (evento) {
      if (evento.target === fundo) sair();
    });
    document.addEventListener("keydown", tecla);
    document.body.appendChild(fundo);
    fechar.focus();
  }

  function rastrearWhatsapp(token) {
    if (tokenDoWhatsapp) return; /* Um formulário por página cuida dos links. */
    tokenDoWhatsapp = token;
    document.addEventListener(
      "click",
      function (evento) {
        var link = evento.target && evento.target.closest && evento.target.closest("a[href]");
        if (!link || !ehWhatsapp(link.href) || link.closest("[role=dialog][aria-label='Formulário']")) return;
        evento.preventDefault();
        evento.stopPropagation();
        abrirPopup(link.href);
      },
      true,
    );
  }

  function montar() {
    document.querySelectorAll("[data-estallo-form]:not([data-estallo-pronto])").forEach(function (lugar) {
      var token = lugar.getAttribute("data-estallo-form");
      lugar.setAttribute("data-estallo-pronto", "");
      var iframe = criarIframe(token, "1");
      var parar = ouvir(iframe, token, function (tipo, dados) {
        if (tipo !== "pronto" || !dados.whatsapp) return;
        parar();
        iframe.remove();
        rastrearWhatsapp(token);
      });
      lugar.appendChild(iframe);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", montar);
  else montar();
})();
