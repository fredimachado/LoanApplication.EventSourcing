# Como um evento é guardado

::: tip Em resumo
Um record de C# vira quatro coisas no KurrentDB: um id, um nome de tipo, os dados em JSON e um pouco de metadados. Esta
página acompanha um `LoanRequested` até o banco e de volta. Ela também mostra a que o nome de tipo guardado amarra o
código e como escolher um bom nome para um evento.
:::

## O formulário por trás de cada folha {#the-form-behind-each-sheet}

Toda folha na [pasta de papel](/pt-BR/concepts/event-sourcing) do banco é um formulário impresso com as mesmas quatro
partes:

- um **número de série**, diferente em cada folha;
- um **título** no alto, "Pedido de empréstimo" ou "Verificação de crédito", para o arquivo saber que tipo de folha é;
- o **corpo**, com os fatos: quem, quanto, qual score;
- uma **nota para o arquivo** em letra miúda, como a edição do formulário usado. O solicitante nunca a lê.

Um evento no KurrentDB tem as mesmas partes. Quando um evento é guardado, o KurrentDB acrescenta o que só o arquivo pode
saber: o [stream](/pt-BR/concepts/streams) em que ele está, o número dele ali, a posição no log inteiro e a hora em que
foi guardado.

## Escrita: de um record a EventData {#writing-from-a-record-to-eventdata}

Todo serviço guarda eventos por um único método no projeto `Shared`:

```csharp
public static EventData Serialize<T>(this T @event) where T : class, IEvent
{
    return new EventData(
        Uuid.NewUuid(),
        @event.GetType().Name,
        data: Encoding.UTF8.GetBytes(JsonSerializer.Serialize(@event, @event.GetType())),
        metadata: Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new Dictionary<string, string>
            {
                { "EventClrTypeName", @event.GetType().AssemblyQualifiedName! }
            }))
    );
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/EventStoreExtensions.cs)

| Parte | Valor aqui | Quem usa |
|---|---|---|
| Id do evento | Um id novo e aleatório a cada vez | O KurrentDB, para reconhecer uma escrita repetida |
| Tipo | O nome da classe, `LoanRequested` | A lista `$et-LoanRequested` do KurrentDB |
| Dados | O record em [JSON](https://developer.mozilla.org/docs/Learn_web_development/Core/Scripting/JSON) | Os serviços |
| Metadados | O nome .NET completo da classe | `Deserialize`, para saber qual classe montar |

O método chama `@event.GetType()` em vez de usar `T`. O Decision Engine guarda a decisão numa variável do tipo `IEvent`,
que não tem propriedades. Serializar pelo tipo declarado guardaria um objeto vazio.

Assim ficam os dados guardados. Os nomes mantêm as letras maiúsculas das propriedades em C#:

```json
{
  "Id": "0f8fad5b-d9cb-469f-a165-70867728950e",
  "Customer": {
    "FullName": "Olivia Harper",
    "NationalId": "3141592653",
    "Address": { "Street": "12 Wattle Street", "City": "Brisbane", "State": "Queensland" }
  },
  "LoanAmount": 12500,
  "Timestamp": "2026-12-02T09:00:00+00:00"
}
```

E os metadados:

```json
{
  "EventClrTypeName": "LoanApplication.EventSourcing.Shared.Events.LoanRequested, LoanApplication.EventSourcing.Shared, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null"
}
```

::: details Mais dois campos de metadados que você pode ver: $traceId e $spanId
O exemplo escreve só `EventClrTypeName`. Quando o rastreamento está ligado, o cliente do KurrentDB acrescenta `$traceId`
e `$spanId` aos metadados antes de enviar o evento. Um serviço que recebe o evento pode então mostrá-lo no mesmo trace.
[Observabilidade](/pt-BR/concepts/observability) explica o que isso oferece.
:::

::: details Um enum guardado é um número
O `JsonSerializer` escreve um
[enum](https://learn.microsoft.com/dotnet/csharp/language-reference/builtin-types/enum) como número, a menos que você
diga outra coisa, e `Serialize` não diz. Então `DecisionType.Automatic` é guardado como `0` e `DecisionType.Manual`
como `1`.

O número guardado não lembra o próprio nome. Coloque um valor novo no começo do enum, ou mude a ordem, e toda decisão
antiga muda de sentido sem nenhum erro. Valores novos precisam ir para o fim.

A API HTTP da aplicação web e as mensagens ao vivo usam nomes, porque `Program.cs` acrescenta um
`JsonStringEnumConverter` para elas. Essa configuração não afeta o que é guardado.
:::

## Leitura: dos bytes de volta a um record {#reading-from-bytes-back-to-a-record}

`Deserialize` faz o contrário. Ele lê o nome da classe nos metadados, encontra essa classe e deixa o serializador JSON
montá-la:

```csharp
// Throws when the event cannot be read, so the caller decides whether to park or skip it.
public static T Deserialize<T>(this ResolvedEvent resolvedEvent) where T : class
{
    var eventClrTypeName = JsonDocument.Parse(resolvedEvent.Event.Metadata)
        .RootElement
        .GetProperty("EventClrTypeName")
        .GetString();

    return (T)JsonSerializer.Deserialize(
        Encoding.UTF8.GetString(resolvedEvent.Event.Data.Span),
        Type.GetType(eventClrTypeName!, throwOnError: true)!)!;
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/EventStoreExtensions.cs)

Muita coisa pode dar errado aqui: metadados que faltam, uma classe que não existe mais, um JSON que não encaixa ou um
evento de tipo diferente do que o chamador pediu. Cada um desses casos lança uma exceção que diz qual é o problema. O
método não a captura, porque a resposta certa depende de quem está pedindo:

| Serviço | Quando um evento não pode ser lido |
|---|---|
| Credit Check, Decision Engine | Registra um erro no log e [estaciona](/pt-BR/concepts/delivery) o evento, que fica separado para uma pessoa olhar |
| Underwriting | Registra um erro no log e pula o evento. A visão do pedido fica como estava |

As duas respostas combinam com os dois trabalhos. Um worker que pulasse um evento deixaria um pedido sem score, e
ninguém saberia. A aplicação web só mostra dados, e um evento estranho não deve esconder todos os outros.

Nos dois casos, a exceção vai para o [log](/pt-BR/concepts/observability) com o número do evento e o seu stream, então
você vê qual evento foi e por que ele falhou.

## A que o nome da classe amarra você {#what-the-class-name-ties-you-to}

`EventClrTypeName` é fácil de usar. Qualquer evento pode ser lido com uma linha, e ninguém precisa manter uma lista de
tipos de evento. O preço é que um nome do seu código agora está escrito em cada evento guardado, para sempre:

- **Renomeie ou mova a classe** e `Type.GetType` não encontra nada. Ler qualquer evento guardado com o nome antigo
  termina então numa exceção. O mesmo vale para renomear o namespace ou o projeto.
- **Outras linguagens não conseguem usá-lo.** Um serviço em Python poderia ler o tipo `LoanRequested`, mas não o nome
  .NET.
- **Quem lê confia nos dados.** Quem puder escrever no KurrentDB escolhe qual tipo .NET o leitor procura e monta.

Renomear a classe também muda o tipo do evento, porque ele é o mesmo nome. Os eventos novos iriam então para outra
lista, como `$et-LoanSubmitted`, e o Credit Check, que escuta `$et-LoanRequested`, não ouviria mais nada.

A solução usual é uma pequena tabela no código, de um nome guardado que nunca muda para o nome que a classe tiver hoje.
Isto é um esboço, não código do repositório:

```csharp
// Not in the repository.
private static readonly Dictionary<string, Type> EventTypes = new()
{
    ["LoanRequested"] = typeof(LoanRequested),
    ["CreditChecked"] = typeof(CreditChecked),
    // ...
};
```

A própria documentação do KurrentDB também
[desaconselha](https://docs.kurrent.io/clients/dotnet/v1.4/appending-events.html) usar o nome de uma classe como tipo do
evento, pelo mesmo motivo. Para um exemplo com cinco eventos e um repositório, a versão curta serve.
[Mudar eventos](/pt-BR/beyond/changing-events) continua daqui.

## Dar nomes aos eventos {#naming-events}

Um bom nome de evento diz o que aconteceu, com as palavras de quem faz o trabalho:

- **Use o passado.** `LoanRequested` (empréstimo pedido), não `RequestLoan` (peça empréstimo). O segundo é um comando,
  algo que você quer que aconteça, e um comando pode ser recusado. Um evento não, porque é história.
- **Diga por quê, não só o que mudou.** `LoanUpdated` não diria nada a quem lê. `LoanDenied` com um `Reason` conta a
  história inteira.
- **Dê nome ao fato, não à próxima etapa.** `CreditChecked` diz que existe um score. Não diz "agora decida", porque quem
  escreve não deve se importar com quem escuta.

`ManualApprovalRequired` é o caso no limite. Parece um pedido, mas o fato é real: as regras olharam o score e concluíram
que uma pessoa precisa decidir.

::: details Quais fatos devem ir dentro do evento?
Coloque o que era verdade naquele momento e o que um leitor precisa. `CreditChecked` traz o score, então o Decision
Engine trabalha sem uma segunda leitura. `LoanApproved` traz quem decidiu e por quê, porque ninguém conseguiria
descobrir isso depois.

`CreditChecked` também copia o `NationalId` de `LoanRequested`. Nada no exemplo lê essa cópia. É mais um lugar onde um
dado pessoal fica para sempre, assunto de [Dados pessoais num log de eventos](/pt-BR/beyond/personal-data).
:::

<div class="deeper">

**Para ir mais fundo:** [Eventos e streams](/pt-BR/reference/events) lista cada evento com os seus campos, e
[Serviços que reagem a eventos](/pt-BR/concepts/event-driven-services) mostra o que acontece depois que um evento é
guardado.

</div>

## Saiba mais {#learn-more}

- KurrentDB, [Acrescentar eventos com o cliente .NET](https://docs.kurrent.io/clients/dotnet/v1.4/appending-events.html)
- Microsoft, [Serialização JSON no .NET](https://learn.microsoft.com/dotnet/standard/serialization/system-text-json/overview)
- Microsoft, [Nomes de assembly](https://learn.microsoft.com/dotnet/standard/assembly/names)
