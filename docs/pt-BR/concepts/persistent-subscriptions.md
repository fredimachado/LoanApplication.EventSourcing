# Assinaturas persistentes

::: tip Em resumo
O Credit Check e o Decision Engine recebem os seus eventos por assinaturas persistentes. O KurrentDB lembra até onde cada
um chegou, espera um sim ou um não para cada evento e separa um evento quando um worker o recusa. Esta página explica
como isso funciona, como os workers preparam tudo e o que significam de verdade as configurações que eles não tocam.
Mostra também onde um grupo novo começa e o que um worker faz quando a sua assinatura cai.
:::

## Uma bandeja para cada setor {#a-tray-for-each-department}

Imagine o arquivista do banco. Cada setor tem uma bandeja na mesa dele. Quando é arquivada uma folha que um setor quer, o
arquivista coloca um cartão na bandeja daquele setor. Alguém da equipe pega um cartão, faz o trabalho e volta para
assinar o recebimento. Só então o arquivista joga o cartão fora.

Se ninguém assina dentro de um prazo, o arquivista supõe que o cartão se perdeu e o entrega de novo. Se alguém devolve um
cartão e diz "não consigo fazer este", o arquivista o coloca numa caixa separada, para uma pessoa olhar.

A equipe não precisa lembrar nada. Todos podem ir embora no meio do dia, e a próxima pessoa começa com o que estiver na
bandeja. Quem lembra é o arquivista.

## O grupo é a bandeja {#the-group-is-the-tray}

Uma [assinatura persistente](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html) é essa bandeja,
mantida pelo KurrentDB. Ela pertence a um stream e tem um nome de **grupo**. O exemplo tem dois:

| Grupo | Lê | Worker |
|---|---|---|
| `credit-check` | `$et-LoanRequested` | Credit Check |
| `decision-engine` | `$et-CreditChecked` | Decision Engine |

Os dois streams são as listas por tipo de evento de
[Streams e a ordem dos eventos](/pt-BR/concepts/streams).

```mermaid
flowchart TB
  S["$et-LoanRequested"] --> G["Grupo credit-check no KurrentDB<br/>lembra a posição e os eventos em aberto"]
  G -- "evento" --> W["Credit Check"]
  W -- "ack: feito" --> G
  W -- "nack: não consegui" --> G
  G -- "estaciona os recusados" --> P["Eventos estacionados"]
```

O grupo vive no banco de dados, não no worker. Pare o Credit Check, e o grupo fica e continua juntando eventos. Inicie-o
de novo, e ele recebe tudo o que perdeu.

## Como um worker prepara a assinatura {#how-a-worker-sets-it-up}

Os dois workers usam o mesmo método para isso, o `ConsumeAsync`, do projeto compartilhado. Ele cria o grupo, conecta-se a
ele e depois lê mensagens num laço:

```csharp
await client.CreateGroupIfMissingAsync(streamName, groupName, logger, stoppingToken);

await using var subscription = client.SubscribeToStream(
    streamName, groupName, cancellationToken: stoppingToken);

await foreach (var message in subscription.Messages.WithCancellation(stoppingToken))
{
    switch (message)
    {
        // ...
    }
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs)

O `switch` trata dois tipos de mensagem. Uma `SubscriptionConfirmation` vem primeiro e diz que o worker está conectado.
Depois vem um `Event` para cada evento, um de cada vez. O `await foreach` espera sempre que não há nada para ler.

::: details O que a preparação faz nos casos estranhos
- **O grupo já existe.** É o caso normal em todo início, menos no primeiro. O KurrentDB responde "já existe", e o worker
  ignora essa resposta e se conecta.
- **Duas cópias iniciam no mesmo instante.** As duas tentam criar o grupo. Uma consegue, a outra recebe "já existe", e as
  duas se conectam.
- **Existe outro grupo no mesmo stream.** Não faz diferença. O worker cria o grupo com o seu próprio nome.
- **O KurrentDB não pode ser alcançado.** O worker registra um erro no log, espera dois segundos e recomeça da primeira
  linha.
:::

## Onde um grupo novo começa {#where-a-new-group-starts}

Quando um grupo é criado, alguém precisa dizer onde ele começa a ler. O padrão é **o fim do stream**: um grupo novo recebe
só os eventos acrescentados depois que ele foi criado. Os eventos guardados antes disso nunca são entregues a ninguém, por
mais que o worker reinicie.

Para este exemplo, isso seria errado. Com o Aspire, todos os serviços iniciam assim que o KurrentDB está pronto, e o
Automated Applicants guarda o primeiro pedido na hora. Se ele chegasse lá antes de o Credit Check criar o seu grupo,
ninguém nunca daria um score a esse pedido. Por isso o código pede o começo:

```csharp
new PersistentSubscriptionSettings(resolveLinkTos: true, startFrom: StreamPosition.Start)
```

Agora não importa quem chega primeiro. Um grupo novo começa no primeiro evento do seu stream e vai avançando. Daí em
diante o grupo lembra o seu lugar, e um worker reiniciado continua dali.

O outro lado dessa escolha: um grupo apagado e criado de novo recebe todo o histórico de novo. Isso não faz mal aos
pedidos. O KurrentDB recusa toda segunda resposta, e o worker escreve "already handled" (já foi tratado) e segue em
frente, como explica [Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery).

::: details O padrão não é um erro
Começar no fim é o certo para um consumidor que só se importa com novidades. Pense num worker novo que envia um e-mail
para cada pedido aprovado. Se começasse do início, ele escreveria para todos os clientes dos últimos anos.
:::

## Ack, nack e silêncio {#ack-nack-and-silence}

Para cada evento, o worker dá uma de duas respostas, e há um terceiro resultado quando ele não dá nenhuma:

| O worker | Código | O KurrentDB |
|---|---|---|
| Fez o trabalho | `subscription.Ack(resolvedEvent)` | Marca o evento como feito |
| Não conseguiu | `subscription.Nack(...Park, reason, resolvedEvent)` | **Estaciona** o evento |
| Não diz nada por 30 segundos | Nenhum | Envia o evento de novo |

Um **nack** é uma confirmação negativa. Ele leva uma instrução, e os workers sempre enviam `Park`:

| Ação do nack | O que o KurrentDB faz |
|---|---|
| `Park` | Separa o evento no stream de estacionados do grupo e segue em frente |
| `Retry` | Envia o evento de novo |
| `Skip` | Esquece o evento para este grupo |

Estacionar não move nem altera o evento. O `LoanRequested` continua no stream do seu pedido. O KurrentDB escreve um link
para ele, com o motivo e a hora, num stream do próprio grupo, aqui
`$persistentsubscription-$et-LoanRequested::credit-check-parked`. O grupo então entrega o próximo evento, e o
estacionado espera até que uma pessoa o [envie de novo](/pt-BR/operations/parked-events).

Um evento sem resposta volta até 10 vezes. Se a décima nova tentativa também ficar sem resposta, o próprio KurrentDB o
estaciona, com o motivo "Reached retry count of 10".

## Vários workers, um grupo {#several-workers-one-group}

Se duas cópias do Credit Check se conectam ao grupo `credit-check`, o KurrentDB divide os eventos entre elas, como duas
pessoas trabalhando na mesma bandeja. Isso se chama
[consumidores concorrentes](https://www.enterpriseintegrationpatterns.com/patterns/messaging/CompetingConsumers.html)
(competing consumers). Cada evento vai para uma delas, e, se essa desaparece, os eventos em aberto dela vão para a outra.

Dois grupos diferentes no mesmo stream não competem. Cada um recebe todos os eventos, como dois setores com uma bandeja
cada. O exemplo roda uma cópia de cada worker. [Mais carga](/pt-BR/beyond/scaling) mostra o que muda com mais.

## As configurações deixadas no padrão {#the-settings-left-at-their-defaults}

O código define `resolveLinkTos` e `startFrom` e não toca no resto. Estes são os padrões do cliente .NET na versão que o
exemplo usa, a 1.6.1:

| Configuração | Padrão | Significado |
|---|---|---|
| `messageTimeout` | 30 segundos | Quanto tempo o KurrentDB espera por uma resposta |
| `maxRetryCount` | 10 | Quantas vezes ele envia um evento de novo antes de estacioná-lo |
| `consumerStrategyName` | `RoundRobin` | Divide os eventos por igual entre os workers conectados |
| `maxSubscriberCount` | 0 | Sem limite de workers conectados |
| `liveBufferSize`, `historyBufferSize` | 500 cada | Quantos eventos novos e antigos o KurrentDB mantém na memória para o grupo |
| `readBatchSize` | 20 | Quantos ele lê do disco por vez |
| `checkPointAfter`, `checkPointLowerBound` | 2 segundos, 10 eventos | Com que frequência ele salva a posição do grupo |

Um worker tem mais uma configuração ao se conectar, `bufferSize`, com padrão 10. É o número de eventos que o KurrentDB
envia adiantado antes de esperar por respostas.

::: details Por que a pausa de dois segundos não esbarra nos 30 segundos
Depois de cada evento, os dois workers esperam dois segundos, para você ver os pedidos andarem. O relógio de um evento
começa quando o KurrentDB o envia, não quando o worker chega até ele, e até 10 são enviados adiantados.

O KurrentDB envia o próximo evento assim que um é confirmado, ou seja, antes da pausa. Num buffer cheio, esse evento
espera dez pausas, então a resposta dele chega cerca de 20 segundos depois do envio. Isso cabe nos 30. Com uma pausa de 4
segundos seriam cerca de 40. Os eventos então estourariam o prazo enquanto esperam a vez, e o KurrentDB os enviaria de
novo. Cada repetição termina numa escrita recusada e numa linha "already handled" no log. Ao deixar um worker mais lento,
diminua `bufferSize` ou aumente `messageTimeout` junto.
:::

::: details O marcador do próprio grupo é salvo tarde, e isso aparece quando o KurrentDB reinicia
Enquanto roda, o KurrentDB sabe exatamente quais eventos estão feitos. Ele salva essa posição em disco só de vez em
quando: quando pelo menos mais 10 eventos terminaram, e nunca a menos de 2 segundos do último salvamento. A documentação
do KurrentDB [diz isso](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html) e avisa que eventos
podem ser recebidos de novo. Então, quando o próprio KurrentDB reinicia, acontece uma de duas coisas:

- **Há uma posição salva.** O grupo volta a ela e entrega de novo os eventos terminados desde então.
- **Ainda não há nenhuma,** porque o grupo nunca terminou 10 eventos numa mesma execução do KurrentDB. O grupo então
  começa como quando era novo, no primeiro evento do stream, e entrega todos de novo.

Nos dois casos nada se perde, e os workers não conseguem acrescentar nada duas vezes. Para cada evento repetido, eles
registram "already handled" no log e o confirmam.

O segundo caso é fácil de alcançar num exemplo que acrescenta quatro pedidos por vez: pare e inicie o contêiner do
KurrentDB com o Docker e leia o log do Credit Check. (O painel do Aspire
[trocaria o contêiner por um vazio](/pt-BR/run/aspire).) Isso vem de como o servidor
[carrega um grupo](https://github.com/kurrent-io/KurrentDB/blob/v26.1.1/src/KurrentDB.Core/Services/PersistentSubscription/PersistentSubscription.cs).
:::

## Quando a assinatura cai {#when-the-subscription-drops}

A conexão entre um worker e o seu grupo pode terminar: o KurrentDB reinicia ou a rede falha. O `await foreach` então
lança uma exceção. Tudo no `ConsumeAsync` fica dentro de um laço, então o worker registra o erro no log, espera e
recomeça:

```csharp
while (!stoppingToken.IsCancellationRequested)
{
    try
    {
        // ...
    }
    // ...
    catch (Exception exception)
    {
        logger.LogError(exception,
            "Subscription to '{StreamName}' in group '{GroupName}' dropped; resubscribing.",
            streamName, groupName);
    }

    await Task.Delay(RetryDelay, stoppingToken);
}
```

`RetryDelay` vale dois segundos. Enquanto o KurrentDB está fora, o worker escreve esse erro várias vezes seguidas. Quando
o KurrentDB responde, o worker registra "Subscribed to '$et-LoanRequested' in group 'credit-check'…" e recebe o que
esperava no grupo. Ninguém precisa reiniciá-lo.

A verificação de saúde diz menos do que parece. `/health` pergunta se o KurrentDB pode ser alcançado, não se o worker está
assinando. As duas respostas podem diferir por um instante, até a próxima tentativa.

A assinatura catch-up da aplicação web usa o mesmo tipo de laço, como mostra
[Assinaturas catch-up](/pt-BR/concepts/catch-up-subscriptions).
[O que acontece quando uma parte falha](/pt-BR/operations/failures) acompanha essa falha do começo ao fim.

<div class="deeper">

**Para ir mais fundo:** [Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery) acompanha um evento
durante uma queda, e [Credit Check](/pt-BR/services/credit-check) percorre o worker linha por linha.

</div>

## Saiba mais {#learn-more}

- KurrentDB, [Assinaturas persistentes no servidor](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html)
- KurrentDB, [Assinaturas persistentes no cliente .NET](https://docs.kurrent.io/clients/dotnet/v1.4/persistent-subscriptions.html)
- Enterprise Integration Patterns, [Competing Consumers](https://www.enterpriseintegrationpatterns.com/patterns/messaging/CompetingConsumers.html)
