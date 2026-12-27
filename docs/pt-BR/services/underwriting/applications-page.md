# A página Applications

::: tip Em resumo
A página Applications é uma moldura HTML vazia e dois scripts. Um abre uma conexão ao vivo com a aplicação web. O outro
busca a lista, a desenha e incorpora cada mudança que chega. A parte interessante é o que acontece quando as duas fontes, a
lista buscada e as mensagens ao vivo, se sobrepõem ou chegam na ordem errada.
:::

![A página Applications mostra quatro totais no topo, botões de filtro abaixo deles e uma tabela de pedidos com valor, score, status e decisão.](/images/applications.png)

## Uma foto e um telefonema {#a-photo-and-a-phone-call}

Você quer saber o que diz o quadro do banco enquanto está em casa. Poderia pedir uma foto dele. A foto é completa, e um
segundo depois já está velha. Ou poderia ficar ao telefone enquanto um colega lê em voz alta cada mudança. Isso está
sempre atualizado, mas você perde tudo o que já estava no quadro antes de ligar.

A página faz as duas coisas. Pede a foto uma vez e fica ao telefone. Para isso funcionar, precisa da resposta a uma
pergunta: se a foto e o telefone discordam, qual dos dois é mais novo?

## A conexão ao vivo {#the-live-connection}

[`hub.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/hub.js) abre uma conexão
[SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction), um canal por onde o servidor pode enviar mensagens
ao navegador a qualquer momento:

```js
const connection = new signalR.HubConnectionBuilder()
    .withUrl('/underwritingHub')
    // Never give up: 0 s, 1 s, 2 s … then every 5 s, so a restarted web app is picked up again.
    .withAutomaticReconnect({ nextRetryDelayInMilliseconds: ({ previousRetryCount }) =>
        Math.min(previousRetryCount * 1000, 5000) })
    .configureLogging(signalR.LogLevel.Warning)
    .build();
```

Por padrão, a reconexão do próprio SignalR para depois de quatro tentativas. Uma página que fica aberta numa segunda tela
não deveria desistir depois de um cafezinho, então esta função sempre devolve um tempo de espera.

O rótulo no canto superior direito mostra o estado: **Connecting…**, **Live**, **Reconnecting…** ou **Offline**. Offline
aparece quando a primeira conexão de todas falha. O SignalR não tenta essa de novo sozinho, então o `hub.js` tenta outra
vez depois de 5 segundos.

Os outros scripts recebem duas funções deste arquivo. `onApplicationChanged` roda a cada mensagem, e `onConnected` roda
depois de cada conexão, inclusive a primeira.

## Primeiro escutar, depois buscar {#listen-first-then-fetch}

Estas são as últimas linhas de [`applications.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/applications.js):

```js
// Order matters: listen before fetching the snapshot, so nothing between the two is missed;
// merge() keeps whichever copy is newer.
onApplicationChanged(({ application }) => {
    merge(application);
    render();
});
onConnected(refresh);
refresh();
```

A página guarda num `Map` todos os pedidos que conhece. Tudo o que chega, de qualquer uma das fontes, passa por uma função:

```js
function merge(view) {
    const current = applications.get(view.id);
    if (current && current.streamRevision >= view.streamRevision) return false;
    applications.set(view.id, view);
    awaitingEvent.delete(view.id);
    if (loaded) flashIds.add(view.id);
    return true;
}
```

`streamRevision` é o número do último evento no stream do pedido, então responde à pergunta sobre a foto e o telefone. O
número maior é o mais novo, por mais tarde que o outro chegue.

```mermaid
sequenceDiagram
  participant P as Página
  participant W as Aplicação web
  P->>W: GET /api/applications
  Note over W: a lista é copiada, Ana está na revisão 1
  W-->>P: mensagem do hub, Ana na revisão 2
  W-->>P: a lista, Ana na revisão 1
  Note over P: 2 é maior que 1, a mensagem vence
```

Sem a comparação, a resposta mais lenta sobrescreveria a mensagem mais nova, e Ana ficaria um passo atrás até outra coisa
mudar.

`onConnected(refresh)` fecha a última brecha. As mensagens enviadas enquanto a página estava offline se perderam. Por isso,
depois de cada reconexão, a página busca a lista inteira de novo e a incorpora.
[Atualizações ao vivo](/pt-BR/concepts/real-time) explica por que o servidor não as guarda.

## Desenhando a lista {#drawing-the-list}

`render()` roda depois de cada mudança e faz três coisas: calcula os quatro totais e os números dos botões de filtro,
atualiza a tabela e atualiza o painel de detalhes, se ele estiver aberto.

Os cinco filtros são funções simples. **In progress** quer dizer `Submitted` ou `CreditChecked`, tudo o que está entre o
balcão e uma decisão. Os filtros trabalham com a lista que está no navegador. Escolher um deles não envia nenhuma
requisição.

A tabela é atualizada com cuidado. Cada pedido mantém a sua linha enquanto a página está aberta. Uma linha só é preenchida
de novo quando a revisão mudou ou quando uma decisão sobre ela acabou de ser enviada, e só é movida se estiver no lugar
errado. Assim, a linha a que você chegou pelo teclado mantém o foco enquanto as outras se movem em volta dela.

::: details Nomes são texto, nunca HTML
Nomes de solicitantes, motivos e nomes de analistas vêm de pessoas. Se a página os pusesse no documento como HTML, um nome
como `<img src=x onerror=...>` rodaria como código no navegador de quem abrisse a página. Esse ataque se chama
[cross-site scripting](https://developer.mozilla.org/docs/Web/Security/Attacks/XSS).

O script cria elementos e define o `textContent` deles, e nunca usa `innerHTML`. O navegador mostra um nome desses como os
caracteres de que ele é feito.
:::

## O painel de detalhes {#the-detail-panel}

Um clique numa linha, ou Enter numa linha com foco, abre um painel à direita. Ele mostra os dados, o motivo da decisão e o
**Event stream**: cada evento deste pedido, com número, tipo, hora e uma linha de texto. O nome do stream também está ali,
para você procurá-lo na [página do próprio KurrentDB](/pt-BR/run/look-inside).

O painel é um elemento [`<dialog>`](https://developer.mozilla.org/docs/Web/HTML/Reference/Elements/dialog). O navegador
fornece boa parte do que um painel precisa: Escape o fecha, e a página atrás dele não pode ser usada enquanto isso. Se um
evento chega com o painel aberto, ele é desenhado de novo, e a entrada nova fica marcada.

## Enviando uma decisão {#sending-a-decision}

O formulário só aparece num pedido com o status **Needs review**. O script envia a requisição e trata a resposta:

```js
if (response.status === 202) {
    reasonInput.value = '';
    // The event may already have arrived over SignalR while the request was in flight.
    if (applications.get(id).streamRevision === submittedRevision) awaitingEvent.add(id);
} else {
    decisionError.textContent = await errorMessage(response);
    decisionError.hidden = false;
    if (response.status === 409) await refreshOne(id);
}
```

`202` quer dizer que o evento está guardado, e não que a lista mudou. Então a página não finge. Ela mostra "Decision
recorded" com um pequeno indicador de espera e **Decision sent…** na tabela. Os dois somem quando o evento chega e `merge`
vê uma revisão maior.

O `if` do primeiro ramo cobre uma corrida. A mensagem do hub pode ultrapassar a resposta da requisição. Nesse caso, o
pedido já está atualizado, e o indicador esperaria por um evento que já veio e passou.

Num `409`, outra pessoa foi mais rápida. A página mantém a mensagem na tela e busca aquele único pedido, para o analista
ver a outra decisão. [Decisões manuais](/pt-BR/services/underwriting/manual-decision) acompanha a requisição no servidor.

::: details Duas pequenas proteções no formulário
**Enter não aprova.** Num formulário HTML, apertar Enter num campo de texto aciona o primeiro botão de envio. Aqui, seria o
**Approve**. O script ignora o Enter no campo do nome, para uma decisão sempre exigir um clique num botão.

**O nome é lembrado.** O nome do analista fica no
[`localStorage`](https://developer.mozilla.org/docs/Web/API/Window/localStorage) do navegador e aparece preenchido da
próxima vez. É uma comodidade. Não prova nada sobre quem está sentado ali.
:::

## Simulate application {#simulate-application}

O botão envia `POST /api/applications/simulate` sem corpo. A página não acrescenta uma linha por conta própria. Ela espera
pelo evento, como todos os outros que estão com a página aberta. Se o filtro escolhido fosse esconder um pedido novo, a
página muda para **All**, para você vê-lo chegar.

## O que acontece nos casos extremos {#what-happens-at-the-edges}

**A aplicação web ainda está lendo o histórico.** A primeira busca recebe um `503` depois de cerca de 10 segundos. A página
mostra "Waiting for the read model…" com a mensagem do servidor e tenta de novo depois de 3 segundos, quantas vezes for
preciso.

**A aplicação web sumiu.** O rótulo muda para **Reconnecting…** e a tabela mantém o que tem. Nada se perde, e nada é novo
também. O rótulo é o único sinal disso.

**Um pedido desaparece.** Para esta página, isso não existe. `merge` acrescenta e substitui, e nunca remove. Se você
[apagar os dados](/pt-BR/operations/reset), uma página que ficou aberta o tempo todo mostra os pedidos antigos ao lado dos
novos até você recarregá-la.

**Horários.** "2 mins ago" é calculado no navegador a partir da hora do evento e atualizado a cada 15 segundos. Se o
relógio do computador está errado, o texto também está. A hora exata aparece quando você aponta para ele.

<div class="deeper">

**Para ir mais fundo:** [A página How it works](/pt-BR/services/underwriting/flow-page) usa a mesma conexão para desenhar
outra coisa. [Atualizações ao vivo](/pt-BR/concepts/real-time) trata do lado do servidor dessas mensagens.

</div>
