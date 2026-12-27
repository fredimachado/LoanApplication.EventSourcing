# Automated Applicants

::: tip Em resumo
O Automated Applicants é o menor programa do exemplo. Ele envia quatro pedidos de empréstimo fixos, um por segundo, e
depois se encerra sozinho. Cada pedido recebe um id novo e vira o primeiro evento de um stream novo no KurrentDB. Sem
esse programa, o banco abriria com o balcão vazio.
:::

## Quatro pessoas no balcão {#four-people-at-the-counter}

Imagine o banco numa manhã comum. Quatro pessoas chegam ao balcão, uma depois da outra. Cada uma entrega um formulário
preenchido, e o atendente abre uma pasta de papel nova com esse formulário como primeira folha. Depois que a quarta
pessoa é atendida, não vem mais ninguém.

Esse é o trabalho inteiro deste programa:

| Solicitante | Estado | Valor pedido |
|---|---|---|
| Alice Spencer | Queensland | 10.000 |
| Bob Johnson | New South Wales | 15.000 |
| Charlie Brown | Victoria | 20.000 |
| Diana Prince | Tasmania | 25.000 |

As pessoas são inventadas. Os nomes, endereços e documentos de identidade estão escritos no código, numa lista chamada
`_loanRequests` em [`AutomatedLoanRequests.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AutomatedApplicants/AutomatedLoanRequests.cs).

Um programa que faz um trabalho e termina costuma ser chamado de **job de execução única** (one-shot job). Os outros
três programas do exemplo continuam rodando e esperam por trabalho. Este não espera por nada.

## Como ele inicia {#how-it-starts}

```csharp
var builder = Host.CreateApplicationBuilder(args);

builder.AddServiceDefaults();

builder.AddKurrentDBClient("eventstore");
builder.Services.AddHostedService<AutomatedLoanRequests>();

var host = builder.Build();
host.Run();
```

`Host.CreateApplicationBuilder` cria um [host genérico](https://learn.microsoft.com/dotnet/core/extensions/generic-host),
o objeto do .NET que lê as configurações, prepara os logs e executa trabalho em segundo plano. Ele não tem servidor web,
então este programa não escuta em nenhuma porta e não tem endpoint de saúde. Depois:

1. `AddServiceDefaults()` adiciona os logs, as métricas e o rastreamento que todos os programas do exemplo compartilham.
   [AppHost e service defaults](/pt-BR/services/apphost) lista o que há ali.
2. `AddKurrentDBClient("eventstore")` registra um cliente do [KurrentDB](https://www.kurrent.io/), o banco de dados que
   guarda os eventos. O endereço vem da connection string chamada `eventstore`.
3. `AddHostedService` registra o `AutomatedLoanRequests`, um
   [`BackgroundService`](https://learn.microsoft.com/dotnet/core/extensions/workers). O host chama o método
   `ExecuteAsync` dele uma vez, quando inicia.

## Um pedido de cada vez {#one-application-at-a-time}

Este é o miolo do `ExecuteAsync`, sem as linhas de log:

```csharp
foreach (var loanRequest in _loanRequests)
{
    // ...
    var eventToAppend = new LoanRequested(
        Guid.NewGuid(),
        loanRequest.CustomerInformation,
        loanRequest.LoanAmount,
        DateTimeOffset.UtcNow);

    await _kurrentDBClient.AppendToStreamAsync(
        $"loanRequest-{eventToAppend.Id:N}",
        StreamState.Any,
        [eventToAppend.Serialize()],
        cancellationToken: stoppingToken);

    await Task.Delay(1000, stoppingToken);
}
```

Para cada pessoa, o programa faz quatro coisas:

1. **Cria um id novo.** `Guid.NewGuid()` devolve um número aleatório de 128 bits. Daqui em diante, ele identifica o
   pedido em todo lugar.
2. **Monta o evento.** `LoanRequested` leva o id, os dados do cliente, o valor e a hora atual em UTC. Ele diz o que
   aconteceu, no passado.
3. **Acrescenta o evento.** O [stream](/pt-BR/concepts/streams) se chama `loanRequest-` mais o id. O `:N` escreve o id com 32
   dígitos hexadecimais, sem hifens. O stream ainda não existe, e o KurrentDB o cria junto com o primeiro evento.
4. **Espera um segundo.** A pausa espalha os pedidos no tempo, para você vê-los chegar um a um.

`Serialize()` é um método de extensão do projeto compartilhado. Ele transforma o evento em JSON e acrescenta o nome do
tipo .NET, para que os leitores consigam transformá-lo de volta em objeto.
[Como um evento é guardado](/pt-BR/concepts/storing-events) acompanha esse método linha por linha.

Depois de acrescentar o evento, este programa não sabe mais nada sobre o pedido. Ele não chama o Credit Check e nunca
fica sabendo o que foi decidido. O Credit Check encontra o evento por conta própria, porque
[assina](/pt-BR/concepts/persistent-subscriptions) todo `LoanRequested` do event store.

::: details O que `StreamState.Any` quer dizer aqui
O segundo argumento de `AppendToStreamAsync` é o estado em que quem grava espera encontrar o stream. `StreamState.Any`
quer dizer "acrescente, qualquer que seja o estado". Quem grava abre mão da verificação de conflitos.

Isso é seguro aqui, porque o id foi criado duas linhas antes e ninguém mais pode ter um stream com ele.
`StreamState.NoStream`, que quer dizer "o stream ainda não pode existir", descreveria a situação com mais exatidão. O
botão **Simulate application** da aplicação web faz o mesmo trabalho e usa `NoStream`.
[Versões e conflitos](/pt-BR/concepts/concurrency) compara as opções.
:::

## Encerrando sozinho {#stopping-by-itself}

Depois do quarto pedido, o serviço escreve `All loan requests have been appended to the stream.` no log e chama
`StopApplication()` no
[`IHostApplicationLifetime`](https://learn.microsoft.com/dotnet/api/microsoft.extensions.hosting.ihostapplicationlifetime),
o objeto com que o código dentro de um host pede para o host parar. `host.Run()` retorna, o `Program.cs` não tem mais
linhas e o processo termina.

Sem essa chamada, o programa ficaria parado, sem nada para fazer. Um host continua rodando até que algo o pare, mesmo
quando todos os seus serviços em segundo plano já terminaram.

Por isso, no painel do Aspire, o resource `automated-applicants` aparece como terminado enquanto os outros estão
rodando. É o resultado esperado.

## Rodando de novo {#running-it-again}

Inicie o programa de novo e mais quatro pedidos aparecem. As pessoas e os valores são os mesmos, mas os ids são novos,
então são quatro streams novos ao lado dos antigos. Nada no exemplo sabe que dois pedidos vêm da mesma pessoa. Para o
banco, uma pasta é identificada pelo número dela, e por mais nada.

A aplicação web tem uma segunda porta de entrada. **Simulate application** envia um pedido em nome de uma entre outras
oito pessoas inventadas, com um valor aleatório de 5.000 a 50.000, em passos de 500. Esse código está na
[aplicação web](/pt-BR/services/underwriting/), não aqui.

## O que acontece nos casos extremos {#what-happens-at-the-edges}

**O KurrentDB está inacessível.** A gravação lança uma exceção, nada no `ExecuteAsync` a captura, e o host para. No
.NET 11, `host.Run()` lança essa mesma exceção, então o processo termina com um
[código de saída](https://en.wikipedia.org/wiki/Exit_status) de falha
([a Microsoft descreve a mudança](https://learn.microsoft.com/dotnet/core/compatibility/extensions/11/ihost-runasync-stopasync-throw-backgroundservice-failure)).
Os pedidos que já foram gravados continuam no event store. Não há nova tentativa nem registro de até onde o job chegou,
então a próxima execução começa de novo pela Alice. Com o Aspire isso é raro, porque o AppHost só inicia o programa
depois que o KurrentDB responde ao health check.

**O programa recebe ordem de parar no meio.** O laço verifica isso antes de cada pedido, e a pausa entre os pedidos
termina na hora. As pessoas que ainda estão na fila não são enviadas.

::: details O primeiro pedido pode chegar antes de o Credit Check estar pronto
Na primeiríssima execução, os quatro programas iniciam quase ao mesmo tempo. O Credit Check precisa criar o seu
[grupo de assinatura](/pt-BR/concepts/persistent-subscriptions) antes de receber qualquer coisa, e o pedido da Alice pode
ser guardado antes disso. É uma corrida entre dois programas que estão iniciando.

O resultado é o mesmo, não importa quem ganhe. O Credit Check cria o seu grupo com o primeiro evento do stream como ponto
de partida, então recebe tudo o que foi guardado antes. Este programa não precisa saber se alguém está escutando.
:::

::: details O que o log contém
Para cada pedido há uma linha, `Appending event {EventId} to stream.`, com o id do pedido. O nome, o endereço e o
documento de identidade não aparecem nela. As pessoas aqui são inventadas, mas num banco de verdade uma linha de log com o
evento inteiro copiaria dados pessoais para um lugar onde ninguém espera encontrá-los. Com o id, você acha todo o resto no
KurrentDB. [Dados pessoais num log de eventos](/pt-BR/beyond/personal-data) trata desse tipo de problema.

O construtor também recebe um `IServiceScopeFactory` que o código nunca usa.
:::

<div class="deeper">

**Para ir mais fundo:** o [Credit Check](/pt-BR/services/credit-check) pega o evento que este programa deixa para trás.
[Eventos e streams](/pt-BR/reference/events) lista cada campo de `LoanRequested`.

</div>
