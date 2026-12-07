<!--
 * 404 错误页面
 *
 * 功能说明：
 * - 显示页面未找到的错误提示
 * - 展示具体的错误信息
 * - 处理路由不存在的情况
 *
 * 路由：/pages/error/404?errMsg={errorMessage}
-->
<template>
    <view :style="skinStyle">
        <view>
            <!-- 显示404错误页面标题 -->
            <text style="font-size: 25px;color: #333;">
                404 页面未找到
            </text>
        </view>
        <view>
            <!-- 显示错误消息 -->
            <text style="font-size: 18px;color: #999;">
                {{errMsg}}
            </text>
        </view>
		<!-- 在非H5环境下显示fix-window组件 -->
		<!-- #ifndef H5 -->
		<fix-window />
		<!-- #endif -->
    </view>
</template>


<script lang="ts">
    import { defineComponent } from 'vue'

    export default defineComponent({
        data() {
            return {
                errMsg: ''
            }
        },
        onLoad(query) {
            this.errMsg = query?.errMsg || ''
        }
    })
</script>

<style>
	/* #ifndef H5 */
	page {
		padding-top: 85px;
	}
	/* #endif */
</style>
