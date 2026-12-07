<template>
    <view class="uni-table">
        <uni-table border stripe>
            <uni-tr>
                <uni-th align="center">错误信息</uni-th>
                <uni-th width="100" align="center">路由</uni-th>
                <uni-th width="100" align="center">时间</uni-th>
                <uni-th width="100" align="center">搜索</uni-th>
            </uni-tr>
            <uni-tr v-for="(log,index) in logs" :key="index">
                <uni-td>
                    <text class="err-msg">Error in {{log.info}}: `{{log.err}}`</text>
                </uni-td>
                <uni-td>
                    <navigator class="err-route" :url="log.route">{{log.route}}</navigator>
                </uni-td>
                <uni-td>
                    <text>{{log.time}}</text>
                </uni-td>
                <uni-td>
                    <!-- #ifdef H5 -->
                    <a v-for="engine in engines" :href="engine.url.replace('ERR_MSG', encodeURIComponent(String(log.err)))"
                        target="_blank" class="err-search">{{engine.name}}</a>
                    <!-- #endif -->
                </uni-td>
            </uni-tr>
        </uni-table>
    </view>
</template>

<script lang="ts">
    import { defineComponent } from 'vue'

    export interface ErrorLog {
        info: string
        err: unknown
        route: string
        time: string | number
    }

    type SearchEngine = { name: string; url: string }

    export default defineComponent({
        data() {
            return {
                engines: [{
                    name: '百度',
                    url: 'https://www.baidu.com/baidu?wd=ERR_MSG'
                }, {
                    name: '谷歌',
                    url: 'https://www.google.com/search?q=ERR_MSG'
                }]
            };
        },
        computed: {
            logs() { return this.$store.state.error.logs }
        },
        methods: {
            search(_engine: SearchEngine, _log: ErrorLog): void {

            }
        }
    })
</script>

<style>
    .err-msg {
        color: #FF0000;
    }

    .err-search {
        margin-right: 10px;
    }
</style>
