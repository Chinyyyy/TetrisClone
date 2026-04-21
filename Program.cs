using System.IO;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using TetrisClone;
using TetrisClone.Data;
using TetrisClone.Hubs;
using TetrisClone.Services;

var builder = WebApplication.CreateBuilder(args);

// Logs
builder.Logging.ClearProviders();
builder.Logging.AddConsole();
builder.Logging.AddDebug();

// DataProtection
var dataProtectionKeysPath = Path.Combine(builder.Environment.ContentRootPath, ".aspnet", "DataProtection-Keys");
Directory.CreateDirectory(dataProtectionKeysPath);

builder.Services.AddDataProtection()
    .SetApplicationName("TetrisClone")
    .PersistKeysToFileSystem(new DirectoryInfo(dataProtectionKeysPath));

// 🔥 DB (SOLO ESTO, NO factory)
builder.Services.AddDbContext<AppDbContext>(options =>
{
    var connectionString = builder.Configuration.GetConnectionString("Postgres");
    options.UseNpgsql(connectionString);
});

builder.Services.AddDistributedMemoryCache();

// 🔥 SESSION (para guardar usuario)
builder.Services.AddHttpContextAccessor();
builder.Services.AddSession();

// 🔥 API
builder.Services.AddControllers();

// Blazor + SignalR
builder.Services.AddRazorComponents()
    .AddInteractiveServerComponents();

builder.Services.AddSignalR();

// Servicios
builder.Services.AddScoped(_ => new HttpClient());
builder.Services.AddScoped<AuthService>();
builder.Services.AddScoped<UserSession>();

var app = builder.Build();

// Middleware
app.UseHttpsRedirection();
app.UseAntiforgery();

// 🔥 SESSION (antes de controllers)
app.UseSession();

app.MapStaticAssets();
app.MapHub<GameHub>("/gamehub");

// API
app.MapControllers();

app.MapRazorComponents<App>()
    .AddInteractiveServerRenderMode();

app.Run();