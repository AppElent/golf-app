# The phone half of Fairway Watch (APP-1106): hands the round to the watch app
# and takes the scores entered on it, over WatchConnectivity. Autolinked from
# `modules/`.
Pod::Spec.new do |s|
  s.name           = 'FairwayWatchConnectivity'
  s.version        = '1.0.0'
  s.summary        = 'Fairway round sync between the iPhone and the watch app over WatchConnectivity.'
  s.author         = 'AppElent'
  s.homepage       = 'https://github.com/AppElent/golf-app'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'WatchConnectivity'
  s.source_files   = '**/*.swift'
end
