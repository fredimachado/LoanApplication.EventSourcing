# Assinaturas persistentes

::: tip Em resumo
O Credit Check e o Decision Engine recebem os seus eventos por assinaturas persistentes. O KurrentDB lembra até onde cada
um chegou, espera um sim ou um não para cada evento e separa um evento quando um worker o recusa. Esta página explica
como isso funciona, como os workers preparam tudo e o que significam de verdade as configurações que eles não tocam.
Duas delas são as mais importantes: um grupo novo pula os eventos antigos, e uma assinatura que cai continua caída.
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

Os dois workers fazem os mesmos três passos ao iniciar: procurar o grupo, criá-lo se não houver nenhum e conectar.

```csharp
if (subscriptions is null || !subscriptions.Any())
{
    // ...
    await _subscriptionsClient.CreateToStreamAsync(
        StreamName,
        GroupName,
        new PersistentSubscriptionSettings(resolveLinkTos: true),
        cancellationToken: stoppingToken);
}
// ...
var subscription = await _subscriptionsClient.SubscribeToStreamAsync(
    StreamName,
    GroupName,
    EventAppeared,
    SubscriptionDropped,
    cancellationToken: stoppingToken);
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

Daí em diante, a biblioteca cliente chama `EventAppeared` para cada evento, um de cada vez, e `SubscriptionDropped` uma
vez, se a conexão terminar.

::: details O que a preparação faz nos casos estranhos
- **O primeiro início de todos registra um aviso.** O KurrentDB responde "não encontrado" quando um stream não tem nenhum
  grupo. O cliente transforma isso numa exceção, então o worker registra "Failed to list subscriptions for
  '$et-LoanRequested' in group 'credit-check'." com um stack trace e depois cria o grupo. Isso é normal.
- **A verificação vale para qualquer grupo do stream.** `subscriptions.Any()` não olha o nome do grupo. Se alguém criar
  antes outro grupo em `$et-LoanRequested`, o Credit Check encontra esse, pula a criação e falha ao se conectar a um
  grupo que não existe.
- **Um grupo que existe não pode ser criado duas vezes.** Se a listagem falhar por outro motivo, como um tempo esgotado,
  o worker tenta criar um grupo que já está lá, e o KurrentDB recusa. Essa exceção sai de `ExecuteAsync`, e o .NET então
  [encerra o programa](https://learn.microsoft.com/dotnet/api/microsoft.extensions.hosting.hostoptions.backgroundserviceexceptionbehavior)
  por padrão.
:::

## Onde um grupo novo começa {#where-a-new-group-starts}

O código define uma opção, `resolveLinkTos`. Ele não diz onde o grupo deve começar a ler, e o padrão é **o fim do
stream**. Um grupo novo recebe só os eventos acrescentados depois que o grupo foi criado.

Depois do primeiro início isso não importa, porque o grupo existe e lembra o seu lugar. Importa uma vez: para os eventos
guardados antes de o grupo existir. Ninguém entrega esses eventos ao worker, por mais que ele reinicie. Um pedido assim
fica em Submitted para sempre.

::: warning Atenção: isso pode acontecer na primeira execução
Com o Aspire, todos os serviços iniciam ao mesmo tempo, assim que o KurrentDB está pronto. O Automated Applicants guarda
o primeiro pedido na hora. Se ele chegar lá antes de o Credit Check criar o seu grupo, esse pedido nunca recebe um score.
O mesmo pode acontecer uma etapa depois, entre o Credit Check e o Decision Engine. As execuções seguintes são seguras,
porque os grupos já existem, até você [apagar os dados](/pt-BR/operations/reset). O [deploy](/pt-BR/run/kedgr) evita
isso iniciando o Automated Applicants por último.
:::

Mais um argumento faria o grupo começar no primeiro evento. Isto é um esboço, não o código do repositório:

```csharp
// Not in the repository.
new PersistentSubscriptionSettings(resolveLinkTos: true, startFrom: StreamPosition.Start)
```

Com isso, um grupo apagado e criado de novo também recebe todo o histórico de novo. Isso não faz mal aos pedidos, pelo
motivo explicado em [Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery), mas todo evento antigo
acabaria estacionado.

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

Estes são os padrões do cliente .NET na versão que o exemplo usa, a 1.6.1:

| Configuração | Padrão | Significado |
|---|---|---|
| `startFrom` | O fim | Onde um grupo novo começa |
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
novo. Cada repetição termina numa escrita recusada e num erro no log, e gasta mais uma pausa. Ao deixar um worker mais
lento, diminua `bufferSize` ou aumente `messageTimeout` junto.
:::

::: details O marcador do próprio grupo é salvo tarde, e isso aparece quando o KurrentDB reinicia
Enquanto roda, o KurrentDB sabe exatamente quais eventos estão feitos. Ele salva essa posição em disco só de vez em
quando: quando pelo menos mais 10 eventos terminaram, e nunca a menos de 2 segundos do último salvamento. A documentação
do KurrentDB [diz isso](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html) e avisa que eventos
podem ser recebidos de novo. Então, quando o próprio KurrentDB reinicia, acontece uma de duas coisas:

- **Há uma posição salva.** O grupo volta a ela e entrega de novo os eventos terminados desde então. Os workers não
  conseguem acrescentá-los duas vezes, então os estacionam.
- **Ainda não há nenhuma,** porque o grupo nunca terminou 10 eventos numa mesma execução do KurrentDB. O grupo então
  começa como quando era novo, no fim do stream. Os eventos que ainda esperavam não são entregues.

O segundo caso é fácil de alcançar num exemplo que acrescenta quatro pedidos por vez: pare o Credit Check, acrescente um
pedido, depois pare e inicie o contêiner do KurrentDB com o Docker. (O painel do Aspire
[o trocaria por um vazio](/pt-BR/run/aspire).) Isso vem de como o servidor
[carrega um grupo](https://github.com/kurrent-io/KurrentDB/blob/v26.1.1/src/KurrentDB.Core/Services/PersistentSubscription/PersistentSubscription.cs).
Começar o grupo em `StreamPosition.Start` fecha essa brecha também.
:::

## Quando a assinatura cai {#when-the-subscription-drops}

A conexão entre um worker e o seu grupo pode terminar: o KurrentDB reinicia, a rede falha ou o código do próprio worker
lança uma exceção. A biblioteca cliente então chama `SubscriptionDropped`, e isto é tudo o que ele faz:

```csharp
private void SubscriptionDropped(PersistentSubscription subscription, SubscriptionDroppedReason reason, Exception? exception)
{
    _logger.LogError(exception, "Subscription Dropped for '{EventStoreStream}' with reason '{SubscriptionDroppedReason}'.", subscription.SubscriptionId, reason);
}
```

Ele escreve uma linha no log. Nada se conecta de novo. O programa do worker continua rodando, mas não recebe mais eventos
até alguém reiniciá-lo.

A verificação de saúde dele não percebe. `/health` pergunta se o KurrentDB pode ser alcançado, não se o worker está
assinando. Então, quando o KurrentDB volta, o worker informa que está saudável enquanto não faz nada. Os eventos ficam a
salvo nesse meio-tempo. Eles esperam no grupo, e o worker reiniciado os recebe, fora o caso de reinício da caixa acima.

A aplicação web resolve o mesmo problema com um laço que assina de novo, como mostra
[Assinaturas catch-up](/pt-BR/concepts/catch-up-subscriptions). Os workers poderiam usar o mesmo laço.
[O que acontece quando uma parte falha](/pt-BR/operations/failures) acompanha essa falha do começo ao fim.

<div class="deeper">

**Para ir mais fundo:** [Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery) acompanha um evento
durante uma queda, e [Credit Check](/pt-BR/services/credit-check) percorre o worker linha por linha.

</div>

## Saiba mais {#learn-more}

- KurrentDB, [Assinaturas persistentes no servidor](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html)
- KurrentDB, [Assinaturas persistentes no cliente .NET](https://docs.kurrent.io/clients/dotnet/v1.4/persistent-subscriptions.html)
- Enterprise Integration Patterns, [Competing Consumers](https://www.enterpriseintegrationpatterns.com/patterns/messaging/CompetingConsumers.html)
