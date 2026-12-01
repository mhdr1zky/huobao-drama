[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$StateFile,
    [Parameter(Mandatory = $true)][string]$Root,
    [switch]$KeepOpen
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework
[xml]$markup = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
    Title="Huobao Drama - Progres Launcher" Width="610" Height="670" MinWidth="540" MinHeight="610"
    WindowStartupLocation="CenterScreen" ResizeMode="CanResize" Background="#F5F6FA" FontFamily="Segoe UI" FontSize="13">
  <Window.Resources>
    <Style TargetType="Button">
      <Setter Property="Padding" Value="16,9"/><Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Background" Value="#FFFFFF"/><Setter Property="Foreground" Value="#273044"/>
      <Setter Property="BorderBrush" Value="#D7DCE5"/><Setter Property="BorderThickness" Value="1"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Border x:Name="ButtonBorder" CornerRadius="7" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}" Padding="{TemplateBinding Padding}">
          <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
        </Border>
        <ControlTemplate.Triggers>
          <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="ButtonBorder" Property="Opacity" Value="0.85"/></Trigger>
          <Trigger Property="IsEnabled" Value="False"><Setter TargetName="ButtonBorder" Property="Opacity" Value="0.45"/></Trigger>
        </ControlTemplate.Triggers>
      </ControlTemplate></Setter.Value></Setter>
    </Style>
  </Window.Resources>
  <Grid>
    <Grid.RowDefinitions><RowDefinition Height="104"/><RowDefinition Height="*"/><RowDefinition Height="Auto"/></Grid.RowDefinitions>
    <Border Background="#172034" Padding="25,20">
      <StackPanel Orientation="Horizontal" VerticalAlignment="Center">
        <Border Background="#F46A33" Width="46" Height="46" CornerRadius="12" Margin="0,0,14,0">
          <TextBlock Text="H" Foreground="White" FontSize="27" FontWeight="Bold" HorizontalAlignment="Center" VerticalAlignment="Center"/>
        </Border>
        <StackPanel><TextBlock Text="Huobao Drama" Foreground="White" FontSize="22" FontWeight="SemiBold"/>
          <TextBlock Text="Studio produksi drama AI" Foreground="#BCC7DC" Margin="0,3,0,0"/></StackPanel>
      </StackPanel>
    </Border>
    <ScrollViewer Grid.Row="1" VerticalScrollBarVisibility="Auto" Padding="25,23,25,10">
      <StackPanel>
        <TextBlock x:Name="Heading" Text="Menyiapkan aplikasi" FontSize="21" FontWeight="SemiBold" Foreground="#192338"/>
        <TextBlock x:Name="Detail" Text="Memulai pemeriksaan layanan..." TextWrapping="Wrap" Foreground="#566176" Margin="0,8,0,15" LineHeight="20"/>
        <ProgressBar x:Name="Progress" Height="7" IsIndeterminate="True" Foreground="#F46A33" Background="#E4E8EF" BorderThickness="0" Maximum="100"/>
        <Grid Margin="0,8,0,15"><TextBlock x:Name="StageCount" Foreground="#657087" Text="0 dari 5 tahap selesai"/>
          <TextBlock x:Name="Elapsed" Foreground="#657087" HorizontalAlignment="Right" Text="0 detik"/></Grid>
        <StackPanel x:Name="Steps"/>
        <Border x:Name="ErrorBox" Background="#FFF0F0" BorderBrush="#F2C3C3" BorderThickness="1" CornerRadius="8" Padding="12" Margin="0,8,0,0" Visibility="Collapsed">
          <StackPanel><TextBlock Text="Proses perlu perhatian" FontWeight="SemiBold" Foreground="#A12828"/>
            <TextBlock x:Name="ErrorText" TextWrapping="Wrap" Foreground="#8B3333" Margin="0,5,0,0" LineHeight="19"/></StackPanel>
        </Border>
      </StackPanel>
    </ScrollViewer>
    <Border Grid.Row="2" Background="White" BorderBrush="#E2E6EE" BorderThickness="0,1,0,0" Padding="25,13">
      <StackPanel>
        <Grid><Grid.ColumnDefinitions><ColumnDefinition Width="Auto"/><ColumnDefinition Width="*"/><ColumnDefinition Width="Auto"/></Grid.ColumnDefinitions>
          <Button x:Name="LogButton" Content="Buka log" Visibility="Collapsed"/>
          <StackPanel Grid.Column="2" Orientation="Horizontal">
            <Button x:Name="OpenButton" Content="Buka aplikasi" Background="#F46A33" BorderBrush="#F46A33" Foreground="White" Margin="0,0,8,0" Visibility="Collapsed"/>
            <Button x:Name="CloseButton" Content="Sembunyikan"/>
          </StackPanel>
        </Grid>
        <TextBlock x:Name="Footer" Text="Proses tetap berjalan jika jendela ditutup." Foreground="#788296" FontSize="11" Margin="0,10,0,0" TextWrapping="Wrap"/>
      </StackPanel>
    </Border>
  </Grid>
</Window>
'@
$window = [Windows.Markup.XamlReader]::Load((New-Object Xml.XmlNodeReader $markup))
$controls = @{}
foreach ($name in @('Heading', 'Detail', 'Progress', 'StageCount', 'Elapsed', 'Steps', 'ErrorBox', 'ErrorText', 'LogButton', 'OpenButton', 'CloseButton', 'Footer')) {
    $controls[$name] = $window.FindName($name)
}
$script:snapshot = $null
$script:completedAt = $null
$script:stepControls = @{}
$script:windowState = 'running'
$script:lastUiError = ''

function Set-ProgressSnapshot {
    param($Snapshot)
    $script:snapshot = $Snapshot
    $controls.Heading.Text = $Snapshot.Heading
    $controls.Detail.Text = $Snapshot.Detail
    $done = @($Snapshot.Steps | Where-Object { $_.Status -eq 'done' }).Count
    $controls.StageCount.Text = "$done dari $($Snapshot.Steps.Count) tahap selesai"
    foreach ($step in $Snapshot.Steps) {
        if (-not $script:stepControls.ContainsKey($step.Key)) {
            $row = New-Object Windows.Controls.Border
            $row.CornerRadius = 8; $row.Padding = '12,10'; $row.Margin = '0,0,0,6'; $row.BorderThickness = 1
            $grid = New-Object Windows.Controls.Grid
            $column = New-Object Windows.Controls.ColumnDefinition; $column.Width = 38; [void]$grid.ColumnDefinitions.Add($column)
            [void]$grid.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition))
            $marker = New-Object Windows.Controls.TextBlock; $marker.FontSize = 13; $marker.FontWeight = 'SemiBold'; $marker.VerticalAlignment = 'Center'
            [void]$grid.Children.Add($marker)
            $stack = New-Object Windows.Controls.StackPanel; [Windows.Controls.Grid]::SetColumn($stack, 1)
            $label = New-Object Windows.Controls.TextBlock; $label.FontWeight = 'SemiBold'
            $description = New-Object Windows.Controls.TextBlock; $description.TextWrapping = 'Wrap'; $description.FontSize = 12; $description.Margin = '0,3,0,0'
            [void]$stack.Children.Add($label); [void]$stack.Children.Add($description); [void]$grid.Children.Add($stack)
            $row.Child = $grid; [void]$controls.Steps.Children.Add($row)
            $script:stepControls[$step.Key] = @{ Row = $row; Marker = $marker; Label = $label; Description = $description }
        }
        $item = $script:stepControls[$step.Key]
        $item.Label.Text = $step.Label; $item.Description.Text = $step.Detail
        $item.Row.Background = '#FFFFFF'; $item.Row.BorderBrush = '#E3E7EF'; $item.Label.Foreground = '#273044'; $item.Description.Foreground = '#657087'
        switch ($step.Status) {
            'working' { $item.Marker.Text = '...'; $item.Marker.Foreground = '#D65A24'; $item.Row.Background = '#FFF3EB'; $item.Row.BorderBrush = '#F9C7A7' }
            'done' { $item.Marker.Text = 'OK'; $item.Marker.Foreground = '#1C7C4D' }
            'error' { $item.Marker.Text = '!'; $item.Marker.Foreground = '#B52A2A'; $item.Row.Background = '#FFF0F0'; $item.Row.BorderBrush = '#F2C3C3' }
            default { $item.Marker.Text = '-'; $item.Marker.Foreground = '#A0A8B6' }
        }
    }
    $script:windowState = $Snapshot.Status
    $finished = $Snapshot.Status -ne 'running'
    $controls.Progress.IsIndeterminate = -not $finished
    $controls.ErrorBox.Visibility = 'Collapsed'; $controls.LogButton.Visibility = 'Collapsed'; $controls.OpenButton.Visibility = 'Collapsed'
    if (-not $finished) { $controls.Progress.Foreground = '#F46A33'; $script:completedAt = $null }
    if ($finished) {
        $controls.Progress.Value = if ($Snapshot.Status -eq 'error') { 100 * $done / [Math]::Max(1, $Snapshot.Steps.Count) } else { 100 }
        $controls.Progress.Foreground = if ($Snapshot.Status -eq 'error') { '#C43B3B' } else { '#249466' }
        $controls.CloseButton.Content = 'Tutup'
        if ($Snapshot.Status -eq 'error') {
            $script:completedAt = $null
            $controls.ErrorBox.Visibility = 'Visible'; $controls.ErrorText.Text = $Snapshot.Detail
            $controls.LogButton.Visibility = 'Visible'; $controls.Footer.Text = 'Buka log untuk melihat rincian. Jendela ini tetap terbuka sampai ditutup.'
        } else {
            if ($Snapshot.Status -eq 'ready') { $controls.OpenButton.Visibility = 'Visible' }
            $controls.Footer.Text = 'Selesai. Jendela akan menutup otomatis.'
            if (-not $script:completedAt) { $script:completedAt = [DateTime]::UtcNow }
        }
    }
    # A small acknowledgement lets the launcher verify that the GUI is processing updates.
    $acknowledgement = [pscustomobject]@{ Status = $Snapshot.Status; Heading = $controls.Heading.Text; StepCount = $controls.Steps.Children.Count
        Indeterminate = $controls.Progress.IsIndeterminate; ErrorVisible = ($controls.ErrorBox.Visibility -eq 'Visible')
        OpenVisible = ($controls.OpenButton.Visibility -eq 'Visible'); UpdatedAt = [DateTime]::UtcNow.ToString('o') }
    [IO.File]::WriteAllText(($StateFile + '.ui.json'), ($acknowledgement | ConvertTo-Json -Compress))
}

$controls.CloseButton.Add_Click({
    if ($script:windowState -eq 'running') { $window.Hide() } else { $window.Close() }
})
$controls.OpenButton.Add_Click({ if ($script:snapshot.Url) { Start-Process $script:snapshot.Url } })
$controls.LogButton.Add_Click({
    if ($script:snapshot.ErrorService -notin @('backend', 'frontend')) {
        Start-Process explorer.exe -ArgumentList @('"' + $Root + '"')
        return
    }
    $logName = if ($script:snapshot.ErrorService -eq 'frontend') { 'frontend.error.log' } else { 'backend.error.log' }
    $logPath = Join-Path $Root $logName
    if (Test-Path -LiteralPath $logPath) { Start-Process notepad.exe -ArgumentList @('"' + $logPath + '"') }
    else { Start-Process explorer.exe -ArgumentList @('"' + $Root + '"') }
})
$timer = New-Object Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(350)
$timer.Add_Tick({
    try {
        if (Test-Path -LiteralPath $StateFile) {
            $next = Get-Content -LiteralPath $StateFile -Raw -Encoding UTF8 | ConvertFrom-Json
            Set-ProgressSnapshot $next
            $seconds = [Math]::Max(0, [int]([DateTime]::UtcNow - [DateTime]::Parse($next.StartedAt).ToUniversalTime()).TotalSeconds)
            $controls.Elapsed.Text = "$seconds detik"
            if ($next.Status -eq 'running' -and -not (Get-Process -Id $next.WorkerId -ErrorAction SilentlyContinue)) {
                $next.Status = 'error'; $next.Heading = 'Launcher terhenti'; $next.Detail = 'Launcher berhenti sebelum seluruh layanan siap. Periksa log startup, lalu jalankan start.bat lagi.'
                Set-ProgressSnapshot $next
            }
        }
        if (-not $KeepOpen -and $script:completedAt -and ([DateTime]::UtcNow - $script:completedAt).TotalSeconds -ge 4) { $window.Close() }
    } catch {
        # Keep the window responsive and make persistent UI failures diagnosable.
        $cause = $_.Exception
        while ($cause.InnerException) { $cause = $cause.InnerException }
        if ($cause -is [IO.IOException]) { return }
        $message = $_.Exception.Message
        if ($message -ne $script:lastUiError) { Write-Error $message -ErrorAction Continue; $script:lastUiError = $message }
    }
})
$window.Add_Closed({ $timer.Stop() })
$timer.Start()
[void]$window.ShowDialog()
