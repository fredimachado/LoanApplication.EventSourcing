# Eventos estacionados

::: tip Em resumo
Um worker que não consegue tratar um evento não tenta de novo. Ele pede ao KurrentDB para **estacionar** o evento
(park), ou seja, pôr de lado e seguir com o próximo. O pedido então para de andar. Você pode ver os eventos estacionados
na página web do KurrentDB e mandá-los de volta ao worker, mas isso só ajuda quando a causa da falha já passou.
:::

## A bandeja no canto da mesa {#the-tray-on-the-corner-of-the-desk}

A pessoa da mesa de crédito abre uma pasta e não consegue ler o formulário. Parar todo o trabalho seria pior do que
pular uma pasta, então ela a coloca numa bandeja no canto da mesa, com um bilhete dizendo o que há de errado, e pega a
próxima. Alguém precisa olhar a bandeja de vez em quando. Se ninguém olha, aquele solicitante espera sem saber de nada.

O KurrentDB tem uma bandeja dessas para cada grupo de [assinatura persistente](/pt-BR/concepts/persistent-subscriptions),
a posição de leitura que ele guarda para cada worker. O exemplo tem dois grupos, então há duas bandejas.

| Worker | Lê | Os eventos estacionados dele ficam em |
|---|---|---|
| Credit Check | `$et-LoanRequested` | `$persistentsubscription-$et-LoanRequested::credit-check-parked` |
| Decision Engine | `$et-CreditChecked` | `$persistentsubscription-$et-CreditChecked::decision-engine-parked` |

A aplicação web não tem bandeja. A [assinatura catch-up](/pt-BR/concepts/catch-up-subscriptions) dela guarda a própria
posição, e ela pula um evento que não consegue ler, com um erro no log.

## O que faz um evento ser estacionado {#what-gets-an-event-parked}

Os dois workers compartilham o código que pega eventos do grupo. Toda falha, menos uma que veremos logo abaixo, termina
aqui:

```csharp
catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
{
    logger.LogError(exception,
        "Failed to handle event {EventNumber} in '{StreamId}'; parking it.",
        source.EventNumber, source.EventStreamId);
    await subscription.Nack(
        PersistentSubscriptionNakEventAction.Park, exception.Message, resolvedEvent);
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs)

Um **nack** é o contrário de um ack: "eu não tratei isto". Com `Park`, o KurrentDB põe o evento de lado na hora, sem
outra tentativa. Então uma falha que dura um segundo estaciona o evento do mesmo jeito que uma que dura para sempre.

A linha no log é a mesma para qualquer causa. A exceção logo abaixo dela mostra a diferença:

| Por que foi estacionado | A exceção no log | Reenviar ajuda? |
|---|---|---|
| A gravação falhou por um momento | Um erro do KurrentDB, como um timeout | Sim |
| O worker não conseguiu ler o evento | Um erro sobre o JSON ou o tipo .NET | Só depois de corrigir a causa |

**Um evento repetido não é estacionado.** Quando um evento vem pela segunda vez e a primeira deu certo, o KurrentDB recusa
a gravação com um erro de versão esperada. Essa é a única exceção à regra. O worker registra "was already handled" (já foi
tratado) no log, confirma o evento e segue em frente.

**O KurrentDB precisa estar lá.** Estacionar é um pedido ao KurrentDB. Se ele está fora do ar, o evento não é estacionado.
Ele espera no grupo e é entregue de novo quando o worker se reconecta.

Há mais um caminho até a bandeja. Se um worker fica 30 segundos sem responder, o KurrentDB entrega o evento de novo, e
depois de 10 novas tentativas ele mesmo o estaciona. Os workers sempre respondem, então neste exemplo é difícil você ver
isso.

## Como aparece na página {#what-it-looks-like-on-the-page}

A página Applications não sabe nada sobre eventos estacionados. Ela só mostra que um pedido parou:

- Um pedido preso em **Submitted** tem um `LoanRequested` que foi estacionado ou que o Credit Check ainda não pegou.
- Um pedido preso em **Credit checked** tem o mesmo problema com `CreditChecked` e o Decision Engine.

Um worker parado tem a mesma cara. Se todos os pedidos novos estão presos, desconfie primeiro do worker, como
[O que acontece quando uma parte falha](/pt-BR/operations/failures) explica. Se só um está preso, procure um evento
estacionado.

## Encontre um evento estacionado {#find-a-parked-event}

Enquanto o AppHost roda, a página web do KurrentDB fica em `http://localhost:32113`.

1. Clique em **Legacy UI** e depois em **Persistent Subscriptions**.
2. Clique em **+** ao lado de `$et-LoanRequested` ou `$et-CreditChecked` para ver a linha do grupo.
3. Clique em **View Parked Messages** nessa linha. Uma lista vazia quer dizer que nada está estacionado. Você também pode
   digitar o nome do stream de estacionados, da primeira tabela, no **Stream Browser**.

Essas páginas não mostram quantos eventos estão estacionados. O KurrentDB informa isso por HTTP. Isto devolve
[JSON](https://www.json.org/) com um campo `parkedMessageCount`:

```sh
curl http://localhost:32113/subscriptions/%24et-LoanRequested/credit-check/info
curl http://localhost:32113/subscriptions/%24et-CreditChecked/decision-engine/info
```

`%24` é como se escreve um cifrão numa URL.

Um item do stream de estacionados é um link, um evento pequeno que aponta para o original em `loanRequest-<id>`. O
original fica onde estava. Os metadados do próprio link guardam o motivo: as palavras "Client explicitly NAK'ed
message." e depois a mensagem da exceção. Num evento que o worker não conseguiu ler, essa mensagem diz qual classe ou qual
JSON causou o problema. Clique em **JSON** ao lado de um item para ver isso em **Link metadata**.

## Confira o pedido antes {#check-the-application-first}

Antes de mandar qualquer coisa de volta, abra o stream do próprio pedido, `loanRequest-<id>`, e veja o último evento:

- **O evento estacionado é o último.** O trabalho nunca foi feito, e um reenvio pode fazê-lo.
- **Já existe um evento mais novo.** O trabalho foi feito. A gravação pode ter sido guardada e só a resposta se perdeu. Um
  reenvio não faz mal: o worker registra "was already handled" no log e confirma o evento, então ele sai da bandeja.

O motivo está em como os workers gravam. Eles acrescentam com a versão do evento que leram, então a gravação só dá certo
enquanto aquele evento ainda é o último do stream.

## Reenvie {#replay}

Confirme que o worker está rodando **e** com a assinatura ativa. A resposta de `info` acima tem uma lista `connections`,
e ela fica vazia quando nenhum worker está ouvindo. Depois clique em **Replay Parked Messages** no grupo, ou use HTTP:

```sh
curl -X POST -H "Content-Length: 0" \
  http://localhost:32113/subscriptions/%24et-LoanRequested/credit-check/replayParked
curl -X POST -H "Content-Length: 0" \
  http://localhost:32113/subscriptions/%24et-CreditChecked/decision-engine/replayParked
```

O KurrentDB entrega de novo ao worker todos os eventos estacionados e esvazia a bandeja. Um evento que falha outra vez é
estacionado outra vez. Para reenviar só os mais antigos, acrescente `?stopAt=` e um número ao endereço. O KurrentDB então
reenvia os itens cujo número no stream de estacionados é menor do que esse.

É seguro repetir um reenvio. Um pedido nunca pode receber dois scores nem duas decisões automáticas, por causa da
verificação de versão.

::: details Mais fundo: por que o worker deve estar conectado antes do reenvio
O KurrentDB lê os eventos estacionados para a memória, põe todos na fila do grupo e então os marca como reenviados no
stream de estacionados. Dali em diante, eles vivem na fila em memória. Se o KurrentDB reinicia antes que um worker os
pegue, eles não estão em nenhum dos dois lugares. Com um worker conectado, essa janela é curta.
:::

## Quando um reenvio não ajuda {#when-a-replay-cannot-help}

**O evento não pode ser lido.** Os metadados guardados trazem o nome da classe .NET do evento. Se alguém renomeou ou
moveu essa classe, a leitura falha sempre, e um reenvio só passa o evento pela bandeja mais uma vez. Corrija o código
primeiro, inicie o worker e depois reenvie. [Mudar eventos](/pt-BR/beyond/changing-events) explica como mudar um evento
sem isso.

**Ninguém precisa mais do trabalho.** Talvez você já tenha enviado um pedido novo no lugar. Você pode deixar o evento na
bandeja. Para esvaziá-la, apague o stream de estacionados com **Delete** no **Stream Browser**. Isso remove os links e não
mexe nos pedidos. Confira cada item antes, já que a bandeja é esvaziada inteira.

**Nada está estacionado.** Então o problema não é o evento. Ele ainda espera no grupo, porque o worker está parado ou sem
conexão. Não há o que reenviar. Assim que o worker estiver assinando, ele recebe o evento.

## Por que estacionar na hora? {#why-park-at-once}

Havia três escolhas para um evento que falhou: tentar de novo, estacionar ou pular. Pular perde o evento. Tentar de novo
ajuda com problemas curtos, e o KurrentDB oferece isso com `PersistentSubscriptionNakEventAction.Retry`, até 10 vezes
por padrão. Mas uma nova tentativa sem espera pode gastar todas as tentativas no mesmo segundo.

Estacionar na hora é a regra mais simples de ler, e nenhum evento se perde. O preço é que alguém precisa olhar. Um
sistema de verdade tentaria de novo os problemas curtos algumas vezes, estacionaria o resto e mandaria um alerta quando
a contagem de eventos estacionados passasse de zero.

<div class="deeper">

**Para ir mais fundo:** [Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery) explica por que uma
entrega pode acontecer duas vezes, e [O que vigiar em produção](/pt-BR/beyond/monitoring) mostra os números que o
KurrentDB publica sobre eventos estacionados.

</div>

## Saiba mais {#learn-more}

- KurrentDB, [Parked messages](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html#parked-messages)
- KurrentDB, [The admin UI](https://docs.kurrent.io/server/v26.1/features/admin-ui.html)
- Microsoft, [Dead-letter queues](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-dead-letter-queues),
  a mesma ideia numa fila de mensagens
