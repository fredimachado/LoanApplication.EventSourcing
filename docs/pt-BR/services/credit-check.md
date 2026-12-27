# Credit Check

::: tip Em resumo
O Credit Check espera por novos pedidos de empréstimo, dá a cada um um score aleatório de 1 a 9 e acrescenta o score ao
stream do pedido. O KurrentDB entrega os eventos a ele e lembra até onde ele chegou. Esta página percorre o programa da
primeira linha até a confirmação no fim de cada evento, e depois mostra o que acontece quando um passo falha.
:::

## A segunda mesa {#the-second-desk}

No banco, as pastas novas caem numa bandeja na mesa de quem consulta o crédito. Essa pessoa pega a pasta de cima,
consulta o solicitante, acrescenta uma folha que diz "score: 6" com a data de hoje e devolve a pasta ao arquivo. Depois,
risca a pasta de uma lista, para que ninguém a entregue de novo.

O Credit Check é essa pessoa. A "consulta" é um número aleatório, porque o exemplo não tem um birô de crédito para
perguntar.

```mermaid
flowchart TB
  Req["$et-LoanRequested<br/>todo evento LoanRequested"]
  Group["Grupo credit-check<br/>o KurrentDB lembra a posição"]
  CC["Credit Check<br/>sorteia um score de 1 a 9"]
  Stream["loanRequest-{id}<br/>o stream do próprio pedido"]
  Req --> Group
  Group -->|"entrega um evento"| CC
  CC -->|"acrescenta CreditChecked"| Stream
  CC -.->|"ack ou estacionamento"| Group
```

`$et-LoanRequested` é um [stream que o KurrentDB preenche sozinho](/pt-BR/concepts/streams), com um link para cada evento
do tipo `LoanRequested`. O Credit Check lê só esse stream, por mais pedidos que existam.

## Como ele inicia {#how-it-starts}

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();

builder.AddKurrentDBClient("eventstore");
builder.Services.AddSingleton(
    new KurrentDBPersistentSubscriptionsClient(KurrentDBClientSettings.Create(
        builder.Configuration.GetConnectionString("eventstore")!)));
builder.Services.AddHostedService<CreditCheckService>();

var app = builder.Build();
app.MapDefaultEndpoints();
app.Run();
```

O Credit Check não tem páginas nem API. Mesmo assim, tem um pequeno servidor web, porque `MapDefaultEndpoints()` dá a ele
um endereço `/health`, em que uma ferramenta num servidor pode perguntar "você está bem?".

Ele usa dois clientes do KurrentDB. O `KurrentDBClient` lê e acrescenta eventos. O `KurrentDBPersistentSubscriptionsClient`
cuida das [assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions), em que o servidor lembra a posição de um
leitor. O pacote do Aspire registra só o primeiro, então o `Program.cs` monta o segundo à mão, com a mesma connection
string.

O trabalho em si está em [`CreditCheckService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs), um serviço em segundo plano.

## Garantindo que o grupo existe {#making-sure-the-group-exists}

Uma assinatura persistente pertence a um **grupo** com nome, e alguém precisa criar esse grupo uma vez. O Credit Check
faz isso quando inicia:

```csharp
try
{
    subscriptions = await _subscriptionsClient.ListToStreamAsync(
        StreamName, TimeSpan.FromSeconds(30), cancellationToken: stoppingToken);
}
catch (Exception exception)
{
    _logger.LogWarning(exception,
        "Failed to list subscriptions for '{StreamName}' in group '{GroupName}'.",
        StreamName, GroupName);
}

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
```

Ele pergunta quais grupos o stream `$et-LoanRequested` tem. Se não houver nenhum, cria o `credit-check`. Depois assina, e
o KurrentDB começa a entregar eventos.

Num banco de dados novo, a primeira chamada falha. O KurrentDB responde "não encontrado" quando um stream não tem nenhum
grupo, e o cliente transforma isso em exceção. Por isso, a primeira execução registra um **aviso** (warning) com um
stack trace, `Failed to list subscriptions for '$et-LoanRequested' in group 'credit-check'.`, e em seguida cria o grupo
como deveria. Esse aviso é normal uma vez. Nas execuções seguintes, o log diz que a assinatura já existe.

`resolveLinkTos: true` é a única configuração que o código escolhe. As entradas de `$et-LoanRequested` são links, e essa
configuração manda o KurrentDB entregar o evento que está por trás de cada link. Todo o resto fica com os padrões do
cliente, listados em [Eventos e streams](/pt-BR/reference/events#persistent-subscription-groups).

::: details Duas pequenas falhas nessa verificação
**Ela pergunta se o stream tem algum grupo, não se tem este.** Se você criasse outro grupo em `$et-LoanRequested`, o
Credit Check pularia a criação e depois não conseguiria assinar, porque o `credit-check` não existe. O exemplo tem um
grupo por stream, então isso não aparece.

**Um grupo novo começa no fim do stream.** O código não define `StartFrom`, e nesse caso o cliente pede o fim. Os pedidos
que já estavam em `$et-LoanRequested` quando o grupo foi criado nunca são entregues.
[Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions) explica essa configuração.
:::

## Lendo um evento {#reading-one-event}

O KurrentDB chama o método `EventAppeared` para cada evento, um depois do outro:

```csharp
var @event = resolvedEvent.Deserialize<LoanRequested>();
if (@event is null)
{
    _logger.LogError(
        "Failed to deserialize event from '{StreamName}' in group '{GroupName}'.",
        StreamName, GroupName);
    await subscription.Nack(
        PersistentSubscriptionNakEventAction.Park, "Failed to deserialize.", resolvedEvent);
    return;
}
```

`Deserialize` transforma o JSON guardado de volta em um `LoanRequested`. Ele devolve `null` quando isso falha, por
exemplo porque os metadados citam uma classe que não existe mais. O Credit Check não tem o que fazer com um evento desses,
e tentar de novo falharia do mesmo jeito. Então ele o **estaciona**: `Nack` quer dizer "não confirmado", e `Park` pede ao
KurrentDB que ponha o evento de lado, num stream separado, e siga com o próximo.

## Sorteando o score {#drawing-the-score}

```csharp
var randomCreditScore = Random.Shared.Next(1, 10); // Credit score between 1 and 9
var creditChecked = new CreditChecked(
    @event!.Id, randomCreditScore, @event.Customer.NationalId, DateTimeOffset.UtcNow);
// ...

await _kurrentDBClient.AppendToStreamAsync(
    $"loanRequest-{@event.Id:N}",
    StreamState.StreamRevision(resolvedEvent.Event.EventNumber),
    [creditChecked.Serialize()],
    cancellationToken: cancellationToken);

await subscription.Ack(resolvedEvent);
```

1. **Sortear.** O limite superior de `Next(1, 10)` não entra, então o score vai de 1 a 9, todos com a mesma chance. O
   valor pedido e o solicitante não têm influência nenhuma.
2. **Montar o evento.** `CreditChecked` leva o id do pedido, o score, o documento de identidade e a hora.
3. **Acrescentar ao stream do próprio pedido**, com uma condição. O último evento do stream ainda precisa ser o
   `LoanRequested` que acabou de ser lido. `EventNumber` é a posição desse evento, 0 para o primeiro evento de um stream.
4. **Confirmar.** `Ack` diz ao KurrentDB que este evento está pronto. Só agora a posição do grupo avança para depois
   dele.

A ordem dos dois últimos passos importa. Se o Credit Check confirmasse primeiro e caísse em seguida, o pedido ficaria sem
score e ninguém tentaria de novo. Na ordem usada, uma queda só pode causar uma segunda entrega, e a condição do passo 3
cuida dela. [Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery) percorre os casos.

::: details Por que a condição importa mais aqui do que de costume
Suponha que o Credit Check grave o score 6 e caia antes do ack. O KurrentDB entrega o mesmo `LoanRequested` de novo, e o
programa sorteia outro número, digamos 2. Sem a condição, o stream teria dois scores diferentes para o mesmo pedido.

Com ela, o KurrentDB recusa a segunda gravação, porque o stream já passou da revisão 0. O 6 permanece. A gravação
recusada é uma exceção, então o evento vai para o stream de estacionados, mesmo que o pedido esteja bem.
:::

## Quando algo falha {#when-something-fails}

Tudo o que está na seção anterior roda dentro de um `try`. Qualquer exceção termina aqui:

```csharp
catch (Exception exception)
{
    _logger.LogError(exception, "Failed to check credit for '{EventId}'.", @event?.Id);
    await subscription.Nack(
        PersistentSubscriptionNakEventAction.Park, exception.Message, resolvedEvent);
}
```

Há uma tentativa por entrega. Um problema curto de rede e um evento sem conserto recebem o mesmo tratamento: os dois são
estacionados, com a mensagem da exceção como motivo. O pedido fica então em **Submitted** até alguém
[reenviar o evento estacionado](/pt-BR/operations/parked-events).

| O que acontece | Para onde vai o evento | Como fica o pedido |
|---|---|---|
| Score gravado, ack enviado | Concluído | Credit checked |
| O evento não pode ser lido | Estacionado | Submitted, para sempre |
| O KurrentDB recusa a gravação porque o stream avançou | Estacionado | Bem, ele já tem um score |
| A gravação falha por outro motivo | Estacionado | Submitted, até um reenvio |
| O programa para antes do ack | Entregue de novo | Depende de a gravação ter chegado ou não |

## A pausa de dois segundos {#the-two-second-pause}

O método termina com `await Task.Delay(TimeSpan.FromSeconds(2), cancellationToken)`. Não há razão técnica para isso. A
pausa deixa o exemplo mais lento, para você conseguir acompanhar os eventos na tela.

Ela vem **depois** do ack. Um pedido sozinho recebe o score assim que chega. Quando vários chegam juntos, cada um espera
as pausas dos que estão na frente, porque o cliente entrega um evento de cada vez. O Automated Applicants envia um pedido
por segundo e o Credit Check trata um a cada dois segundos, então se forma uma fila curta. Uma cópia do programa dá conta
de no máximo 30 pedidos por minuto.

::: details A pausa e o tempo limite do servidor
O KurrentDB envia ao cliente até 10 eventos adiantados, para que o próximo já esteja ali quando o atual terminar. Cada um
deles tem 30 segundos para ser confirmado. Depois disso, o KurrentDB supõe que ele se perdeu e o entrega de novo.

Com dois segundos por evento, o último de 10 eventos no buffer espera cerca de 20 segundos. Cabe. Com uma pausa de quatro
segundos não caberia: os eventos seriam entregues de novo enquanto a primeira cópia ainda esperava no buffer. Um trabalho
lento num handler precisa de um `messageTimeout` maior ou de um buffer menor. [Mais carga](/pt-BR/beyond/scaling) volta a
esse assunto.
:::

## O que acontece nos casos extremos {#what-happens-at-the-edges}

**O KurrentDB está fora do ar quando o programa inicia.** Listar os grupos falha com um aviso, e criar o grupo falha com
uma exceção que nada captura. O host para e o processo termina com falha. O programa não espera pelo KurrentDB. Ele conta
com o AppHost para iniciá-lo na hora certa.

**A conexão cai mais tarde.** O cliente encerra a assinatura e chama `SubscriptionDropped`, que registra um erro no log e
não faz mais nada. O processo continua rodando, mas não recebe mais eventos. Quando o KurrentDB volta, o `/health` diz
**Healthy** de novo, porque só verifica se o banco de dados responde. Só um reinício faz o Credit Check voltar ao
trabalho. Esse é o ponto mais fraco dos dois workers.
[O que acontece quando uma parte falha](/pt-BR/operations/failures) mostra como reconhecer isso, e
[O que vigiar em produção](/pt-BR/beyond/monitoring), como perceber a tempo.

**O programa é parado.** Os eventos entregues e não confirmados voltam para o grupo e são entregues ao próximo assinante.
Se o programa está na pausa de dois segundos, a pausa cancelada também encerra a assinatura, então o log pode mostrar
`Subscription Dropped` com o motivo `Disposed` como erro. Numa parada normal, essa linha não indica problema.

<div class="deeper">

**Para ir mais fundo:** o [Decision Engine](/pt-BR/services/decision-engine) reage ao score.
[Chamar um birô de crédito de verdade](/pt-BR/beyond/real-credit-checks) troca o número aleatório por um serviço externo e
mostra por que isso é mais difícil do que parece.

</div>
