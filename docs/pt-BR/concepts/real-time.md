# Atualizações ao vivo

::: tip Em resumo
A página Applications muda sozinha quando chega um score ou uma decisão. A aplicação web envia cada evento novo a todos os
navegadores abertos por uma conexão que fica aberta, usando SignalR. Esta página explica o hub, a única mensagem que ele
envia, por que os eventos antigos não são enviados e como um navegador volta a ficar em dia depois de uma desconexão.
:::

## Uma campainha em vez de uma pergunta por minuto {#a-bell-instead-of-a-question-every-minute}

Pense na sala de espera do banco. Um cliente poderia ir ao balcão a cada minuto e perguntar "alguma novidade?". Na maioria
das vezes a resposta é não. O atendente fica ocupado dizendo não, e a novidade, quando vem, já tem até um minuto.

Ou o banco instala uma campainha. O cliente se senta e lê o jornal. Quando algo acontece, a campainha toca e uma voz diz o
que foi.

A campainha tem um ponto fraco. Se o cliente sai por um momento, ela toca sem ele. Então quem volta para dentro deve
primeiro olhar o quadro e depois voltar a escutar a campainha.

Uma página web tem as mesmas opções. Ela pode perguntar ao servidor de novo e de novo, o que se chama **polling**. Ou pode
manter uma conexão aberta e deixar o servidor falar primeiro, o que se chama **push**. Este exemplo faz push.

## SignalR e o hub {#signalr-and-the-hub}

O [SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction) é a parte do ASP.NET Core para push. Ele mantém
uma conexão com cada navegador, por um [WebSocket](https://developer.mozilla.org/docs/Web/API/WebSockets_API) quando
possível, e deixa o servidor chamar uma função da página pelo nome.

O lado do servidor dessa conexão é um **hub**. Este é ele inteiro:

```csharp
public class UnderwritingHub : Hub
{
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingHub.cs)

Ele está vazio de propósito. Métodos num hub servem para mensagens do navegador para o servidor, e a página não tem
nenhuma. Quando um analista de crédito decide, a página envia uma [requisição HTTP](/pt-BR/concepts/http-apis) comum, que
tem um código de status para cada resultado. O hub é um alto-falante, e não um telefone.

## De um evento a todos os navegadores {#from-an-event-to-every-browser}

O alto-falante é usado num lugar só, o [laço que lê os eventos](/pt-BR/concepts/catch-up-subscriptions):

```csharp
var view = store.Apply(@event, resolved.Event.EventNumber.ToUInt64());
// Before CaughtUp this is history being replayed, not news for open browsers.
if (view is not null && caughtUp)
    await hub.Clients.All.SendAsync("ApplicationChanged",
        new ApplicationChanged(view, view.History[^1]), stoppingToken);
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingService.cs)

Primeiro o evento entra na [lista da memória](/pt-BR/concepts/read-models), depois o novo estado daquele pedido sai para
todos os navegadores. A mensagem traz duas coisas:

- `application`, a visão inteira depois da mudança;
- `event`, a última linha do histórico, que diz o que acabou de acontecer.

A página Applications usa a primeira. A página How it works usa também a segunda, para decidir qual ponto vai para onde.

```mermaid
sequenceDiagram
  participant K as KurrentDB
  participant U as UnderwritingService
  participant H as Hub
  participant A as Navegador de Jane
  participant B as Navegador de Sam
  K->>U: LoanApproved
  U->>U: Atualiza a lista na memória
  U->>H: ApplicationChanged
  H->>A: ApplicationChanged
  H->>B: ApplicationChanged
```

O endpoint que guarda a decisão de Jane não envia nada aos navegadores. Não precisa. O evento volta do KurrentDB como
qualquer outro, então uma decisão de Jane, um score do Credit Check e um evento escrito por algum programa futuro chegam à
página do mesmo jeito.

::: details Por que a visão inteira e não só a mudança
Uma mensagem só com "o score agora é 6" seria menor. Mas aí a página teria que saber aplicar cada tipo de evento, que é o
trabalho da projeção, escrito uma segunda vez em JavaScript. E uma mensagem perdida deixaria a página errada até alguém
recarregá-la.

Com a visão inteira, só a mensagem mais nova importa. Uma página que perdeu três delas fica certa de novo com a quarta.
:::

::: details Por que o histórico não é enviado
Quando a aplicação web inicia, ela lê todos os eventos já guardados. Os navegadores que ficaram abertos se reconectam
sozinhos, às vezes antes de isso terminar. Sem a verificação de `caughtUp`, eles receberiam tudo como se tivesse acabado de
acontecer: centenas de linhas piscariam, e a página How it works encenaria um ano de empréstimos.

Então o laço fica em silêncio até o KurrentDB dizer que o passado acabou. Os navegadores não perdem nada, porque carregam a
lista pronta quando se conectam.
:::

## No navegador: primeiro escute, depois carregue {#in-the-browser-listen-first-then-load}

Quando a página abre, ela precisa de duas coisas: a lista como está agora e toda mudança depois disso. A ordem importa:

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

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/applications.js)

Se a página carregasse a lista primeiro e escutasse depois, uma mudança no meio se perderia. Ela escuta primeiro, então
pode acontecer o contrário: chega uma mensagem ao vivo, e depois a lista vem com uma cópia mais antiga do mesmo pedido.
`merge` resolve isso comparando [revisões](/pt-BR/concepts/streams):

```js
function merge(view) {
    const current = applications.get(view.id);
    if (current && current.streamRevision >= view.streamRevision) return false;
    applications.set(view.id, view);
    // ...
    return true;
}
```

Vence o número maior, não importa o que chegou antes. Uma mensagem que chega duas vezes não muda nada. A revisão é um juiz
melhor do que a hora, porque o KurrentDB soma um a ela a cada evento do stream.

## Depois de uma pausa {#after-a-break}

Notebooks dormem e servidores reiniciam. O SignalR não guarda mensagens para um navegador que não está lá, então o que for
enviado nesse meio-tempo se perde para ele.

A página faz o que o cliente deveria fazer: volta para dentro, olha o quadro e escuta de novo. `onConnected(refresh)` roda
na primeira conexão e em cada uma das seguintes, e carrega a lista inteira de novo.

A conexão em si é tentada de novo enquanto a página estiver aberta:

```js
.withAutomaticReconnect({ nextRetryDelayInMilliseconds: ({ previousRetryCount }) => Math.min(previousRetryCount * 1000, 5000) })
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/hub.js)

Na hora, depois de 1 segundo, de 2 segundos e assim por diante, até chegar a uma tentativa a cada 5 segundos. O intervalo
padrão do SignalR desiste depois de quatro tentativas. A pequena etiqueta no alto da página mostra o estado:
Connecting, Live, Reconnecting ou Offline.

::: details A página How it works não olha o quadro
Essa página só encena as mensagens que recebe. Ela não carrega uma lista, porque mostra movimento e não um estado. Um evento
que aconteceu enquanto ela estava desconectada nunca é encenado, então um ponto pode faltar ou pular uma etapa. Para uma
animação, tudo bem. Para qualquer coisa em que as pessoas confiam, use o padrão da página Applications.
:::

::: details Várias cópias da aplicação web
`Clients.All` significa todos os navegadores conectados a esta cópia do programa. Com duas cópias, muitas vezes seria
preciso um [backplane](https://learn.microsoft.com/aspnet/core/signalr/scale), um canal pelo qual as cópias repassam
mensagens umas às outras.

Este desenho não precisa. Cada cópia tem a própria assinatura, recebe todos os eventos e avisa os próprios navegadores. Um
backplane até atrapalharia: cada navegador receberia cada mensagem uma vez por cópia. O que você precisa é que um navegador
fique com uma cópia enquanto se conecta, o que se chama sticky sessions. [Mais carga](/pt-BR/beyond/scaling) traz o resto.
:::

::: details Quem ouve o alto-falante?
Todos que conseguem abrir a página. O hub não pede login, e cada mensagem traz a visão completa, com o nome e o documento de
identidade do solicitante. As pessoas deste exemplo são inventadas. Num sistema de verdade, o hub precisaria da mesma
proteção da API, e a mensagem traria menos. Veja [Segurança num sistema de verdade](/pt-BR/beyond/security).
:::

<div class="deeper">

**Para ir mais fundo:** [A página Applications](/pt-BR/services/underwriting/applications-page) e
[A página How it works](/pt-BR/services/underwriting/flow-page) mostram o lado do navegador por inteiro.

</div>

## Saiba mais {#learn-more}

- Microsoft, [Introdução ao SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction)
- Microsoft, [Hospedagem e escala do SignalR](https://learn.microsoft.com/aspnet/core/signalr/scale)
