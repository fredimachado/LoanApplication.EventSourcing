# A lista por trás da página

::: tip Em resumo
O `UnderwritingService` lê os eventos de todos os pedidos, desde o primeiro já gravado, e depois continua escutando. O
`LoanApplicationStore` os transforma numa lista na memória. A API espera a primeira passada terminar, então ninguém vê
meia lista. Se a conexão cai, o serviço retoma logo depois do último evento que viu.
:::

## Um leitor, um quadro {#one-reader-one-board}

Pense na pessoa que cuida do quadro na parede. De manhã, o quadro está vazio. Ela abre o arquivo na folha mais antiga e
vai avançando, atualizando o quadro a cada uma. Até chegar à folha mais nova, uma placa diz "aguarde". Depois a placa sai.
Daí em diante, ela fica ao lado do arquivo e, sempre que entra uma folha, atualiza o quadro e anuncia o que mudou.

Só essa pessoa escreve no quadro. Essa única regra elimina uma família inteira de problemas.

```mermaid
stateDiagram-v2
  state "Relendo o histórico" as Replay
  state "Ao vivo" as Live
  state "Esperando 2 segundos" as Wait
  [*] --> Replay: começa no primeiro evento
  Replay --> Live: CaughtUp
  Live --> Wait: queda
  Replay --> Wait: queda
  Wait --> Replay: antes do primeiro CaughtUp
  Wait --> Live: depois dele
```

## Assinando todos os pedidos {#subscribing-to-all-applications}

Cada worker lê um stream. A aplicação web precisa de cada evento de cada pedido, então usa outro tipo de assinatura, em
[`UnderwritingService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingService.cs):

```csharp
await using var subscription = client.SubscribeToAll(start,
    filterOptions: new SubscriptionFilterOptions(StreamFilter.Prefix(StreamPrefix)),
    cancellationToken: stoppingToken);
```

`SubscribeToAll` lê o log global do KurrentDB, em que os eventos de todos os streams estão na ordem em que foram gravados.
O filtro mantém os streams cujo nome começa com `loanRequest-`. Quem filtra é o KurrentDB, então links, eventos de sistema
e outros streams nunca chegam ao programa.

`start` é onde começar. No início ele é `FromAll.Start`, o comecinho do log. Esta é uma
[assinatura catch-up](/pt-BR/concepts/catch-up-subscriptions): o servidor não lembra nada sobre este leitor. Não há grupo
nem ack.

## O que acontece com cada evento {#what-happens-for-each-event}

A assinatura entrega mensagens uma a uma. Este é o ramo que trata um evento:

```csharp
case StreamMessage.Event(var resolved):
    start = FromAll.After(resolved.OriginalPosition!.Value);
    LoanApplicationView? view;
    try
    {
        view = store.Apply(resolved.Deserialize<IEvent>(), resolved.Event.EventNumber.ToUInt64());
    }
    catch (Exception exception)
    {
        logger.LogError(exception,
            "Skipping event {EventNumber} in '{StreamId}': the read model could not apply it.",
            resolved.Event.EventNumber, resolved.Event.EventStreamId);
        continue;
    }

    // Before CaughtUp this is history being replayed, not news for open browsers.
    if (view is not null && caughtUp)
        await hub.Clients.All.SendAsync("ApplicationChanged",
            new ApplicationChanged(view, view.History[^1]), stoppingToken);
    break;
```

1. **Lembrar a posição.** `start` avança para logo depois deste evento. Se a conexão cair, a próxima assinatura começa
   ali.
2. **Transformar o JSON em evento e aplicá-lo.** O store atualiza a entrada do pedido, usando como revisão o número do
   evento no stream dele.
3. **Seguir em frente se isso falhar.** O serviço registra um erro no log e pega o próximo evento. Um evento ruim não pode
   parar a lista para todo mundo.
4. **Avisar os navegadores**, mas só quando é novidade. `view.History[^1]` é a última entrada do histórico, a que este
   evento acabou de acrescentar.

## Mudando a lista {#changing-the-list}

[`LoanApplicationStore`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/LoanApplicationStore.cs) é um dicionário que leva do id do pedido a uma
`LoanApplicationView`. O método `Apply` encontra a entrada atual e pede a nova a uma função separada:

```csharp
var current = _applications.GetValueOrDefault(applicationId);
var updated = LoanApplicationProjection.Apply(current, @event, revision);
if (updated is null || ReferenceEquals(updated, current))
    return null;

_applications[applicationId] = updated;
return updated;
```

`LoanApplicationProjection.Apply` contém as regras: o que um `CreditChecked` faz com uma entrada, o que um `LoanDenied`
faz. [Modelos de leitura e projeções](/pt-BR/concepts/read-models) a percorre. Ela nunca altera uma entrada. Devolve uma
nova, ou a mesma, quando o evento não se encaixa. Isso acontece em dois casos:

- um evento de um pedido cujo `LoanRequested` nunca foi visto
- um segundo `LoanRequested` para o mesmo id

Nos dois, `Apply` devolve `null` e nenhum navegador é avisado.

::: details Por que não há uma trava
Um servidor web trata muitas requisições ao mesmo tempo, então várias threads leem a lista enquanto o serviço escreve
nela. Três coisas mantêm isso seguro sem uma trava em volta de tudo:

- **Um só escritor.** Só o `UnderwritingService` chama `Apply`, e trata um evento de cada vez. Nenhum outro escritor
  consegue interromper a sequência "ler a entrada, calcular, gravar de volta".
- **Um dicionário feito para isso.** O
  [`ConcurrentDictionary`](https://learn.microsoft.com/dotnet/api/system.collections.concurrent.concurrentdictionary-2)
  permite leituras durante uma gravação.
- **Entradas que nunca mudam.** Uma `LoanApplicationView` é um record imutável. Uma requisição que está transformando uma
  delas em JSON não tem como vê-la pela metade, porque uma atualização põe um objeto novo no lugar.

Se um dia aparecesse um segundo escritor, `Apply` poderia perder uma atualização. O comentário acima do método avisa.
:::

## Nada de meia lista {#no-half-lists}

Enquanto o serviço lê o histórico, a lista está incompleta. Um pedido aprovado na semana passada ainda pode parecer sem
decisão, porque o último evento dele ainda não foi lido. Mostrar isso seria pior do que não mostrar nada. Um analista
poderia tentar decidir algo que já foi resolvido há tempos.

O KurrentDB envia a mensagem `CaughtUp` quando uma assinatura chega ao fim do log. O serviço a repassa:

```csharp
case StreamMessage.CaughtUp:
    if (!caughtUp)
        logger.LogInformation("Read model caught up with {Count} applications.",
            store.GetAll().Count);
    caughtUp = true;
    store.MarkCaughtUp();
    break;
```

`MarkCaughtUp` completa uma [`Task`](https://learn.microsoft.com/dotnet/api/system.threading.tasks.taskcompletionsource)
chamada `CaughtUp` no store. Todo endpoint que lê a lista espera antes por essa task, por no máximo 10 segundos. Passado
esse tempo, responde `503` com `Read model is still loading`, e a página tenta de novo sozinha.

Depois, a espera não custa nada. Uma task completa continua completa, então a verificação passa na hora pelo resto da vida
do programa.

## Quando a conexão cai {#when-the-connection-drops}

Tudo isso roda dentro de um laço:

```csharp
catch (Exception exception)
{
    logger.LogError(exception,
        "Subscription to '{StreamPrefix}*' dropped; resubscribing.", StreamPrefix);
    await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
}
```

Depois de dois segundos, o laço assina de novo a partir de `start`. Ele repete isso até o KurrentDB responder, então a
aplicação web se recupera sem reiniciar. Os dois workers têm o mesmo tipo de laço, e
[O que acontece quando uma parte falha](/pt-BR/operations/failures) acompanha os três durante uma queda.

`caughtUp` continua `true` depois da primeira vez. Por isso, os eventos perdidos durante a interrupção são enviados aos
navegadores como novidade. É o certo, porque as páginas abertas não os viram.

## O que acontece nos casos extremos {#what-happens-at-the-edges}

**Um evento não pode ser transformado de volta em objeto.** Ele é pulado com um erro no log, e a entrada daquele pedido
fica sem um passo. A lista continua assim até o programa reiniciar com um código que consiga ler o evento. Um reinício relê
tudo, então não há nada para consertar.

**Aplicar um evento lança uma exceção.** Um exemplo é um `LoanRequested` guardado sem cliente: o JSON é válido, mas o
código que lê o nome do cliente falha. O mesmo `catch` cuida desse caso. O evento é pulado, a assinatura continua, e a
entrada fica como estava antes.

**O envio aos navegadores falha.** Esse passo fica fora do `try` interno, então a exceção encerra a assinatura, e o log diz
que ela **caiu** (`dropped`). `start` já tinha avançado para depois do evento, e a lista já o tem, então o serviço assina
de novo a partir dali. A ordem dos passos é uma escolha. Se `start` avançasse por último, o mesmo evento seria aplicado uma
segunda vez.

**O histórico é longo.** Todo início lê todos os eventos. Com as poucas centenas do exemplo, isso leva um instante. Com
milhões, a aplicação web responderia `503` por um bom tempo depois de cada início.
[Mais carga](/pt-BR/beyond/scaling) descreve o que as equipes fazem nesse caso.

**O banco de dados é esvaziado com a aplicação web rodando.** A lista não percebe. Ela mantém os pedidos antigos até o
programa reiniciar, porque nenhum evento diz "esqueça isto". A posição que ela lembra também pertence ao log antigo.
[Apague os dados](/pt-BR/operations/reset) mostra os passos.

::: details De que é feita a posição
Uma posição no log global é um par de números, chamados commit e prepare. O serviço só a devolve ao KurrentDB e nunca olha
dentro dela.

Ela não é a mesma coisa que a revisão. A revisão conta os eventos dentro de um stream: 0, 1, 2. A posição diz onde o
evento está no log que todos os streams compartilham. O serviço precisa da posição para continuar a leitura e da revisão
para detectar [conflitos](/pt-BR/concepts/concurrency).
:::

<div class="deeper">

**Para ir mais fundo:** [Decisões manuais](/pt-BR/services/underwriting/manual-decision) usa esta lista para saber se um
analista pode decidir. [Assinaturas catch-up](/pt-BR/concepts/catch-up-subscriptions) compara os dois tipos de assinatura.

</div>
