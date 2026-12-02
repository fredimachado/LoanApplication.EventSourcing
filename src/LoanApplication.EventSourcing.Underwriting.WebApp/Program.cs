using System.Text.Json.Serialization;
using LoanApplication.EventSourcing.Underwriting.WebApp;
using LoanApplication.EventSourcing.Underwriting.WebApp.Applications;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();

builder.AddKurrentDBClient("eventstore");

builder.Services.AddHostedService<UnderwritingService>();
builder.Services.AddSingleton<LoanApplicationStore>();

builder.Services.AddRazorPages();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddSignalR().AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

var app = builder.Build();

// Configure the HTTP request pipeline.
if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Error");
    // The default HSTS value is 30 days. You may want to change this for production scenarios, see https://aka.ms/aspnetcore-hsts.
    app.UseHsts();
}

app.UseHttpsRedirection();
app.UseStaticFiles();

app.UseRouting();

app.UseAuthorization();

app.MapDefaultEndpoints();
app.MapRazorPages();
app.MapHub<UnderwritingHub>("/underwritingHub");
app.MapApplicationEndpoints();

app.Run();
